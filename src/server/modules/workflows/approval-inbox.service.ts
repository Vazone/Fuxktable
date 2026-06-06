import { z } from "zod"
import { Prisma, type DataRecord, type Field } from "@prisma/client"
import { plainFieldValueText, recordOption } from "@/lib/record-title"
import { notFound } from "@/server/common/errors"
import { prisma } from "@/server/db/prisma"
import { requireAppPermission } from "@/server/modules/apps/app.service"
import { visibleFieldsForUser } from "@/server/modules/fields/field-visibility"
import { recordWhereForUser } from "@/server/modules/records/record-permissions"
import { visibleTableWhere } from "@/server/modules/tables/table-permissions"
import { visibleViewWhere } from "@/server/modules/views/view-permissions"
import { approvalOptionIdsForState, approvalStateFromValue, isApprovalField } from "@/server/modules/workflows/approval.service"

export const listApprovalInboxOptionsSchema = z.object({
  limit: z.number().int().min(1).max(50).default(10)
})

function asValues(value: unknown): Record<string, unknown> {
  if (value && typeof value === "object" && !Array.isArray(value)) return value as Record<string, unknown>
  return {}
}

function semanticRole(field: Field) {
  const config = field.config
  if (!config || typeof config !== "object" || Array.isArray(config)) return undefined
  const semantic = (config as { semantic?: { role?: string } }).semantic
  return semantic && typeof semantic === "object" ? semantic.role : undefined
}

function dueDateField(fields: Field[]) {
  return (
    fields.find((field) => field.type === "date" && semanticRole(field) === "dueDate") ??
    fields.find((field) => field.type === "date" && /截止|到期|期望|预计/.test(field.name))
  )
}

function tableViewId(table: { views: Array<{ id: string; type: string; visibility?: string }> }) {
  return table.views.find((view) => view.type === "grid")?.id ?? table.views[0]?.id
}

function reviewRecordWhere(tableId: string, fieldId: string, optionIds: string[]) {
  return {
    tableId,
    deletedAt: null,
    OR: optionIds.map((optionId) => ({
      values: { path: [fieldId], equals: optionId }
    }))
  } satisfies Prisma.DataRecordWhereInput
}

function inboxItem(input: {
  record: DataRecord
  fields: Field[]
  approvalField: Field
  table: { id: string; name: string; icon: string | null; views: Array<{ id: string; type: string; visibility?: string }> }
}) {
  const values = asValues(input.record.values)
  const option = recordOption({ id: input.record.id, values }, input.fields)
  const dueField = dueDateField(input.fields)
  const dueValue = dueField ? plainFieldValueText(dueField, values[dueField.id]).trim() : ""
  return {
    id: `${input.record.id}:${input.approvalField.id}`,
    recordId: input.record.id,
    tableId: input.table.id,
    tableName: input.table.name,
    tableIcon: input.table.icon,
    viewId: tableViewId(input.table),
    title: option.label,
    subtitle: option.subtitle,
    approvalFieldId: input.approvalField.id,
    approvalFieldName: input.approvalField.name,
    state: approvalStateFromValue(input.approvalField, values[input.approvalField.id]),
    stateLabel: plainFieldValueText(input.approvalField, values[input.approvalField.id]).trim() || "审批中",
    dueDate: dueValue || null,
    updatedAt: input.record.updatedAt
  }
}

export async function listApprovalInbox(userId: string, appId: string, options: z.infer<typeof listApprovalInboxOptionsSchema>) {
  const permissionApp = await requireAppPermission(userId, appId, "read")
  const tableWhere = await visibleTableWhere(userId, permissionApp.workspaceId)
  const app = await prisma.businessApp.findFirst({
    where: { id: appId, deletedAt: null },
    include: {
      base: {
        include: {
          tables: {
            where: tableWhere,
            orderBy: { sortOrder: "asc" },
            include: {
              fields: { where: { deletedAt: null }, orderBy: { sortOrder: "asc" } },
              views: {
                where: visibleViewWhere(userId),
                orderBy: { sortOrder: "asc" },
                select: { id: true, type: true, visibility: true }
              }
            }
          }
        }
      }
    }
  })
  if (!app || app.base?.deletedAt) throw notFound("App not found")
  if (!app.base) return { items: [], total: 0 }

  const items: ReturnType<typeof inboxItem>[] = []
  let total = 0

  for (const table of app.base.tables) {
    const visibleFields = await visibleFieldsForUser(userId, table.id, table.fields)
    const approvalFields = visibleFields.filter(isApprovalField)
    for (const approvalField of approvalFields) {
      const reviewOptionIds = approvalOptionIdsForState(approvalField, "review")
      if (reviewOptionIds.length === 0) continue
      const where = {
        AND: [
          await recordWhereForUser(userId, table.id, "read"),
          reviewRecordWhere(table.id, approvalField.id, reviewOptionIds)
        ]
      } satisfies Prisma.DataRecordWhereInput
      const [records, count] = await Promise.all([
        prisma.dataRecord.findMany({
          where,
          orderBy: { updatedAt: "desc" },
          take: options.limit
        }),
        prisma.dataRecord.count({ where })
      ])
      total += count
      items.push(...records.map((record) => inboxItem({ record, fields: visibleFields, approvalField, table })))
    }
  }

  items.sort((left, right) => new Date(right.updatedAt).getTime() - new Date(left.updatedAt).getTime())
  return { items: items.slice(0, options.limit), total }
}
