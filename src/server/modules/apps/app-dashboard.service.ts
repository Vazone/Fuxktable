import { z } from "zod"
import type { DataRecord, Field, Prisma } from "@prisma/client"
import { prisma } from "@/server/db/prisma"
import { requireAppDashboardPermission } from "@/server/modules/apps/app.service"
import { stripRecordsValuesForFields, visibleFieldsForUser } from "@/server/modules/fields/field-visibility"
import { recordWhereForUser } from "@/server/modules/records/record-permissions"
import { withComputedValues } from "@/server/modules/records/record.service"
import { visibleTableWhere } from "@/server/modules/tables/table-permissions"
import { visibleViewWhere } from "@/server/modules/views/view-permissions"

type FieldLike = Pick<Field, "id" | "name" | "type" | "config" | "sortOrder">
type RecordWithValues = Omit<DataRecord, "values"> & { values: Record<string, unknown> }

export const appDashboardOptionsSchema = z.object({
  limit: z.number().int().min(1).max(12).default(6)
})

function asValues(value: unknown): Record<string, unknown> {
  if (value && typeof value === "object" && !Array.isArray(value)) return value as Record<string, unknown>
  return {}
}

function configObject(field: FieldLike) {
  return field.config && typeof field.config === "object" && !Array.isArray(field.config) ? field.config as Record<string, unknown> : {}
}

function semanticRole(field: FieldLike) {
  const semantic = configObject(field).semantic
  return semantic && typeof semantic === "object" && "role" in semantic ? String((semantic as { role?: unknown }).role ?? "") : ""
}

function numericValue(value: unknown) {
  const number = Number(value)
  return Number.isFinite(number) ? number : 0
}

function dateValue(value: unknown) {
  if (typeof value !== "string" || !value) return undefined
  const date = new Date(`${value.slice(0, 10)}T00:00:00.000Z`)
  return Number.isNaN(date.getTime()) ? undefined : date
}

function selectOptionLabel(field: FieldLike, value: unknown) {
  const options = configObject(field).options
  if (!Array.isArray(options)) return String(value ?? "未设置")
  const option = options.find((item): item is { id?: unknown; label?: unknown } => Boolean(item && typeof item === "object" && "id" in item && String((item as { id?: unknown }).id) === String(value)))
  return option?.label ? String(option.label) : String(value ?? "未设置")
}

function selectOptionColor(field: FieldLike, value: unknown) {
  const options = configObject(field).options
  if (!Array.isArray(options)) return "gray"
  const option = options.find((item): item is { id?: unknown; color?: unknown } => Boolean(item && typeof item === "object" && "id" in item && String((item as { id?: unknown }).id) === String(value)))
  return typeof option?.color === "string" ? option.color : "gray"
}

function preferredField(fields: FieldLike[], predicate: (field: FieldLike) => boolean, fallback?: (field: FieldLike) => boolean) {
  return fields.find(predicate) ?? (fallback ? fields.find(fallback) : undefined)
}

export function buildAppDashboardSummary(
  tables: Array<{
    id: string
    name: string
    icon?: string | null
    fields: FieldLike[]
    views: Array<{ id: string; type: string; visibility?: string }>
    records: RecordWithValues[]
  }>,
  options: z.infer<typeof appDashboardOptionsSchema> = { limit: 6 }
) {
  const tableSummaries = tables.slice(0, options.limit).map((table) => {
    const doneField = preferredField(table.fields, (field) => field.type === "checkbox" && semanticRole(field) === "completed", (field) => field.type === "checkbox")
    const metricField =
      preferredField(
        table.fields,
        (field) => (field.type === "number" || field.type === "formula" || field.type === "rollup") && semanticRole(field) === "amount",
        (field) => field.type === "number" || field.type === "formula" || field.type === "rollup"
      )
    const groupField = preferredField(
      table.fields,
      (field) => field.type === "singleSelect" && ["approvalState", "salesStage", "status"].includes(semanticRole(field)),
      (field) => field.type === "singleSelect"
    )
    const dueField = preferredField(table.fields, (field) => field.type === "date" && semanticRole(field) === "dueDate", (field) => field.type === "date")
    const completed = doneField ? table.records.filter((record) => Boolean(record.values[doneField.id])).length : 0
    const metricTotal = metricField ? table.records.reduce((sum, record) => sum + numericValue(record.values[metricField.id]), 0) : null
    const now = new Date()
    now.setHours(0, 0, 0, 0)
    const soon = new Date(now)
    soon.setDate(soon.getDate() + 14)
    const dueSoon = dueField
      ? table.records.filter((record) => {
          const date = dateValue(record.values[dueField.id])
          return date ? date >= now && date <= soon : false
        }).length
      : 0
    const groupCounts = groupField
      ? [...new Set(table.records.map((record) => record.values[groupField.id]).filter((value) => value !== null && value !== undefined && value !== ""))]
          .map((value) => ({
            value,
            label: selectOptionLabel(groupField, value),
            color: selectOptionColor(groupField, value),
            count: table.records.filter((record) => record.values[groupField.id] === value).length
          }))
          .sort((a, b) => b.count - a.count)
          .slice(0, 5)
      : []

    return {
      tableId: table.id,
      tableName: table.name,
      tableIcon: table.icon ?? null,
      viewId: table.views[0]?.id ?? null,
      viewType: table.views[0]?.type ?? "grid",
      recordCount: table.records.length,
      completed,
      completionRate: table.records.length ? Math.round((completed / table.records.length) * 100) : null,
      metricFieldName: metricField?.name ?? null,
      metricTotal,
      dueFieldName: dueField?.name ?? null,
      dueSoon,
      groupFieldName: groupField?.name ?? null,
      groups: groupCounts
    }
  })

  const totalRecords = tableSummaries.reduce((sum, table) => sum + table.recordCount, 0)
  const completed = tableSummaries.reduce((sum, table) => sum + table.completed, 0)
  const metricTotal = tableSummaries.reduce((sum, table) => sum + (table.metricTotal ?? 0), 0)
  const dueSoon = tableSummaries.reduce((sum, table) => sum + table.dueSoon, 0)

  return {
    totals: {
      tableCount: tables.length,
      recordCount: totalRecords,
      completed,
      completionRate: totalRecords ? Math.round((completed / totalRecords) * 100) : null,
      metricTotal,
      dueSoon
    },
    tables: tableSummaries
  }
}

export async function getAppDashboard(userId: string, appId: string, options: z.infer<typeof appDashboardOptionsSchema>) {
  const app = await requireAppDashboardPermission(userId, appId)
  if (!app.baseId) return buildAppDashboardSummary([], options)
  const tableWhere = await visibleTableWhere(userId, app.workspaceId)

  const tables = await prisma.dataTable.findMany({
    where: { ...tableWhere, baseId: app.baseId },
    orderBy: { sortOrder: "asc" },
    take: options.limit,
    include: {
      fields: { where: { deletedAt: null }, orderBy: { sortOrder: "asc" } },
      views: {
        where: visibleViewWhere(userId),
        orderBy: { sortOrder: "asc" },
        select: { id: true, type: true, visibility: true }
      }
    }
  })
  const withComputed = await Promise.all(
    tables.map(async (table) => {
      const visibleFields = await visibleFieldsForUser(userId, table.id, table.fields)
      const scopedRecords = await prisma.dataRecord.findMany({
        where: await recordWhereForUser(userId, table.id, "read"),
        orderBy: { createdAt: "asc" }
      })
      const records = await withComputedValues(
        table.id,
        table.fields as Field[],
        scopedRecords.map((record) => ({ ...record, values: asValues(record.values) })),
        { userId }
      )
      return {
        ...table,
        fields: visibleFields,
        records: stripRecordsValuesForFields(records, visibleFields)
      }
    })
  )

  return buildAppDashboardSummary(
    withComputed.map((table) => ({
      id: table.id,
      name: table.name,
      icon: table.icon,
      fields: table.fields,
      views: table.views,
      records: table.records
    })),
    options
  ) as Prisma.JsonObject
}
