import { z } from "zod"
import { Prisma } from "@prisma/client"
import { prisma } from "@/server/db/prisma"
import { requirePermission } from "@/server/permissions/policy"
import { getTableWithWorkspace } from "@/server/modules/tables/resource"
import { requireTablePermission, visibleTableWhere } from "@/server/modules/tables/table-permissions"
import { visibleFieldsForUser } from "@/server/modules/fields/field-visibility"
import { visibleRecordIdsForUser } from "@/server/modules/records/record-permissions"

export const listActivitiesOptionsSchema = z.object({
  page: z.number().int().min(1).default(1),
  pageSize: z.number().int().min(1).max(100).default(30)
})

const activityInclude = {
  actor: { select: { id: true, email: true, name: true, avatarUrl: true } },
  table: { select: { id: true, name: true, icon: true } }
} satisfies Prisma.ActivityInclude

type ActivityItem = Prisma.ActivityGetPayload<{ include: typeof activityInclude }>

function objectPayload(payload: Prisma.JsonValue) {
  return payload && typeof payload === "object" && !Array.isArray(payload) ? (payload as Record<string, unknown>) : {}
}

function filterValues(values: unknown, visibleFieldIds: Set<string>) {
  if (!values || typeof values !== "object" || Array.isArray(values)) return values
  return Object.fromEntries(Object.entries(values as Record<string, unknown>).filter(([fieldId]) => visibleFieldIds.has(fieldId)))
}

async function sanitizeActivity(userId: string, activity: ActivityItem, fieldCache: Map<string, Promise<Set<string>>>) {
  if (!activity.tableId) return activity
  let cached = fieldCache.get(activity.tableId)
  if (!cached) {
    cached = visibleFieldsForUser(userId, activity.tableId).then((fields) => new Set(fields.map((field) => field.id)))
    fieldCache.set(activity.tableId, cached)
  }
  const visibleFieldIds = await cached
  const payload = objectPayload(activity.payload)
  const nextPayload: Record<string, unknown> = {
    ...payload,
    values: filterValues(payload.values, visibleFieldIds)
  }
  if (typeof payload.fieldId === "string" && !visibleFieldIds.has(payload.fieldId)) {
    nextPayload.fieldId = null
    nextPayload.fieldName = "受限字段"
    nextPayload.fromValue = null
    nextPayload.toValue = null
  }
  return { ...activity, payload: nextPayload }
}

async function sanitizeActivities(userId: string, items: ActivityItem[]) {
  const fieldCache = new Map<string, Promise<Set<string>>>()
  return Promise.all(items.map((item) => sanitizeActivity(userId, item, fieldCache)))
}

export async function listTableActivities(
  userId: string,
  tableId: string,
  options: z.infer<typeof listActivitiesOptionsSchema>
) {
  const table = await getTableWithWorkspace(tableId)
  await requireTablePermission(userId, tableId, "read")
  const visibleRecordIds = await visibleRecordIdsForUser(userId, tableId, "read")
  const skip = (options.page - 1) * options.pageSize
  const where = {
    workspaceId: table.base.workspaceId,
    tableId,
    OR: [{ recordId: null }, { recordId: { in: visibleRecordIds } }]
  } satisfies Prisma.ActivityWhereInput
  const [items, total] = await prisma.$transaction([
    prisma.activity.findMany({
      where,
      include: activityInclude,
      orderBy: { createdAt: "desc" },
      skip,
      take: options.pageSize
    }),
    prisma.activity.count({ where })
  ])
  return { items: await sanitizeActivities(userId, items), page: options.page, pageSize: options.pageSize, total }
}

export async function listWorkspaceActivities(
  userId: string,
  workspaceId: string,
  options: z.infer<typeof listActivitiesOptionsSchema>
) {
  await requirePermission(userId, workspaceId, "read")
  const tableWhere = await visibleTableWhere(userId, workspaceId)
  const visibleTables = await prisma.dataTable.findMany({
    where: { ...tableWhere, base: { workspaceId } },
    select: { id: true }
  })
  const recordIdsByTable = await Promise.all(visibleTables.map((table) => visibleRecordIdsForUser(userId, table.id, "read")))
  const skip = (options.page - 1) * options.pageSize
  const where = {
    workspaceId,
    OR: [
      { tableId: null },
      ...visibleTables.map((table, index) => ({
        tableId: table.id,
        OR: [{ recordId: null }, { recordId: { in: recordIdsByTable[index] ?? [] } }]
      }))
    ]
  } satisfies Prisma.ActivityWhereInput
  const [items, total] = await prisma.$transaction([
    prisma.activity.findMany({
      where,
      include: activityInclude,
      orderBy: { createdAt: "desc" },
      skip,
      take: options.pageSize
    }),
    prisma.activity.count({ where })
  ])
  return { items: await sanitizeActivities(userId, items), page: options.page, pageSize: options.pageSize, total }
}
