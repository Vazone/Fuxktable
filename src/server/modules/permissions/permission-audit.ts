import { Prisma } from "@prisma/client"
import { badRequest } from "@/server/common/errors"
import { prisma } from "@/server/db/prisma"
import { requirePermission } from "@/server/permissions/policy"

export const permissionActivityActions = [
  "member.upserted",
  "member.invited",
  "member.invitation.accepted",
  "member.invitation.cancelled",
  "member.removed",
  "member.owner.transferred",
  "app.access.updated",
  "app.member.upserted",
  "app.member.removed",
  "table.access.updated",
  "table.member.upserted",
  "table.member.removed",
  "field.created",
  "view.updated",
  "field.updated",
  "audit.retention.pruned"
] as const
export type PermissionActivityAction = (typeof permissionActivityActions)[number]
const permissionResourceTypes = ["workspaceMember", "workspaceInvitation", "app", "appMember", "table", "tableMember", "field", "view", "audit"] as const
const minAuditRetentionDays = 30
const maxAuditRetentionDays = 3650
const defaultAuditRetentionDays = 365

const actionLabels: Record<string, string> = {
  "member.upserted": "维护工作区成员",
  "member.invited": "邀请工作区成员",
  "member.invitation.accepted": "接受工作区邀请",
  "member.invitation.cancelled": "取消工作区邀请",
  "member.removed": "移除工作区成员",
  "member.owner.transferred": "转移工作区所有者",
  "app.access.updated": "更新应用访问规则",
  "app.member.upserted": "维护应用成员",
  "app.member.removed": "移除应用成员",
  "table.access.updated": "更新表访问规则",
  "table.member.upserted": "维护表成员",
  "table.member.removed": "移除表成员",
  "field.created": "创建字段",
  "view.updated": "更新视图设置",
  "field.updated": "更新字段设置",
  "audit.retention.pruned": "清理权限审计"
}
const resourceTypeLabels: Record<string, string> = {
  workspaceMember: "工作区成员",
  workspaceInvitation: "工作区邀请",
  app: "应用",
  appMember: "应用成员",
  table: "表",
  tableMember: "表成员",
  field: "字段",
  view: "视图",
  audit: "审计"
}

type PermissionAuditFilters = {
  action?: string | null
  actorId?: string | null
  tableId?: string | null
  resourceType?: string | null
  resourceId?: string | null
  q?: string | null
  limit?: number
}
export type PermissionAuditRetentionInput = {
  retentionDays?: number
}
export type PrunePermissionAuditRetentionInput = PermissionAuditRetentionInput & {
  confirm?: boolean
}
type PermissionAuditActivity = {
  action: string
  resourceType?: string | null
  resourceId?: string | null
  payload: unknown
  actor: { email: string; name: string | null }
  table?: { name: string } | null
}
type CreatePermissionActivityInput = {
  workspaceId: string
  tableId?: string | null
  recordId?: string | null
  actorId: string
  action: PermissionActivityAction
  payload: Prisma.InputJsonObject
}

function safeLimit(value?: number) {
  if (!value || !Number.isFinite(value)) return 30
  return Math.min(Math.max(Math.trunc(value), 1), 200)
}

function safeRetentionDays(value?: number) {
  const configured = value ?? Number(process.env.PERMISSION_AUDIT_RETENTION_DAYS)
  if (!Number.isFinite(configured)) return defaultAuditRetentionDays
  return Math.min(Math.max(Math.trunc(configured), minAuditRetentionDays), maxAuditRetentionDays)
}

function retentionCutoff(retentionDays: number) {
  const cutoff = new Date()
  cutoff.setUTCDate(cutoff.getUTCDate() - retentionDays)
  return cutoff
}

function matchesSearch(activity: PermissionAuditActivity, query: string) {
  const text = [
    activity.action,
    actionLabels[activity.action],
    activity.resourceType ? resourceTypeLabels[activity.resourceType] ?? activity.resourceType : "",
    activity.resourceId,
    activity.actor.name,
    activity.actor.email,
    activity.table?.name,
    JSON.stringify(activity.payload)
  ]
    .filter(Boolean)
    .join(" ")
    .toLocaleLowerCase()
  return text.includes(query.toLocaleLowerCase())
}

function payloadObject(payload: Prisma.InputJsonObject) {
  return payload as Record<string, unknown>
}

function stringPayload(payload: Record<string, unknown>, key: string) {
  const value = payload[key]
  return typeof value === "string" && value.trim() ? value : null
}

function joinedResourceId(...parts: Array<string | null>) {
  return parts.every(Boolean) ? parts.join(":") : null
}

function permissionResource(action: PermissionActivityAction, payload: Record<string, unknown>, tableId?: string | null) {
  if (action === "member.upserted" || action === "member.removed") {
    return { resourceType: "workspaceMember", resourceId: stringPayload(payload, "memberUserId") }
  }
  if (action === "member.owner.transferred") {
    return { resourceType: "workspaceMember", resourceId: stringPayload(payload, "newOwnerUserId") }
  }
  if (action === "member.invited" || action === "member.invitation.accepted" || action === "member.invitation.cancelled") {
    return { resourceType: "workspaceInvitation", resourceId: stringPayload(payload, "invitationId") }
  }
  if (action === "app.access.updated") return { resourceType: "app", resourceId: stringPayload(payload, "appId") }
  if (action === "app.member.upserted" || action === "app.member.removed") {
    return { resourceType: "appMember", resourceId: joinedResourceId(stringPayload(payload, "appId"), stringPayload(payload, "memberUserId")) }
  }
  if (action === "table.access.updated") return { resourceType: "table", resourceId: stringPayload(payload, "tableId") ?? tableId ?? null }
  if (action === "table.member.upserted" || action === "table.member.removed") {
    return { resourceType: "tableMember", resourceId: joinedResourceId(stringPayload(payload, "tableId") ?? tableId ?? null, stringPayload(payload, "memberUserId")) }
  }
  if (action === "field.created" || action === "field.updated") return { resourceType: "field", resourceId: stringPayload(payload, "fieldId") }
  if (action === "view.updated") return { resourceType: "view", resourceId: stringPayload(payload, "viewId") }
  if (action === "audit.retention.pruned") return { resourceType: "audit", resourceId: stringPayload(payload, "workspaceId") }
  return { resourceType: "permission", resourceId: null }
}

function auditSnapshot(value: unknown) {
  if (value === undefined) return undefined
  if (value === null) return Prisma.JsonNull
  return value as Prisma.InputJsonValue
}

export async function createPermissionActivity(tx: Prisma.TransactionClient, input: CreatePermissionActivityInput) {
  const activity = await tx.activity.create({
    data: {
      workspaceId: input.workspaceId,
      tableId: input.tableId ?? undefined,
      recordId: input.recordId ?? undefined,
      actorId: input.actorId,
      action: input.action,
      payload: input.payload
    }
  })
  const payload = payloadObject(input.payload)
  const resource = permissionResource(input.action, payload, input.tableId)
  await tx.permissionAuditLog.create({
    data: {
      id: activity.id,
      workspaceId: input.workspaceId,
      tableId: input.tableId ?? null,
      recordId: input.recordId ?? null,
      actorId: input.actorId,
      action: input.action,
      resourceType: resource.resourceType,
      resourceId: resource.resourceId,
      payload: input.payload,
      before: auditSnapshot(payload.before),
      after: auditSnapshot(payload.after),
      createdAt: activity.createdAt
    }
  })
  return activity
}

async function readPermissionAuditActivities(workspaceId: string, filters: PermissionAuditFilters) {
  const action = filters.action?.trim()
  if (action && !permissionActivityActions.includes(action as (typeof permissionActivityActions)[number])) {
    throw badRequest("Unsupported permission audit action")
  }
  const resourceType = filters.resourceType?.trim()
  if (resourceType && !permissionResourceTypes.includes(resourceType as (typeof permissionResourceTypes)[number])) {
    throw badRequest("Unsupported permission audit resource type")
  }
  const limit = safeLimit(filters.limit)
  const search = filters.q?.trim()
  const items = await prisma.permissionAuditLog.findMany({
    where: {
      workspaceId,
      action: action ? action : { in: [...permissionActivityActions] },
      actorId: filters.actorId?.trim() || undefined,
      tableId: filters.tableId?.trim() || undefined,
      resourceType: resourceType || undefined,
      resourceId: filters.resourceId?.trim() || undefined
    },
    include: {
      actor: { select: { id: true, email: true, name: true, avatarUrl: true } },
      table: { select: { id: true, name: true, icon: true } }
    },
    orderBy: { createdAt: "desc" },
    take: search ? Math.min(limit * 5, 500) : limit
  })
  return search ? items.filter((activity) => matchesSearch(activity, search)).slice(0, limit) : items
}

export async function getPermissionAudit(requestUserId: string, workspaceId: string, filters: PermissionAuditFilters = {}) {
  await requirePermission(requestUserId, workspaceId, "manage")
  const items = await readPermissionAuditActivities(workspaceId, filters)
  return {
    items,
    actions: permissionActivityActions.map((value) => ({ value, label: actionLabels[value] ?? value })),
    resourceTypes: permissionResourceTypes.map((value) => ({ value, label: resourceTypeLabels[value] ?? value }))
  }
}

export async function getPermissionAuditRetention(requestUserId: string, workspaceId: string, input: PermissionAuditRetentionInput = {}) {
  await requirePermission(requestUserId, workspaceId, "manage")
  const retentionDays = safeRetentionDays(input.retentionDays)
  const cutoff = retentionCutoff(retentionDays)
  const [totalCount, expiredCount, oldest, newest] = await Promise.all([
    prisma.permissionAuditLog.count({ where: { workspaceId } }),
    prisma.permissionAuditLog.count({ where: { workspaceId, createdAt: { lt: cutoff } } }),
    prisma.permissionAuditLog.findFirst({ where: { workspaceId }, orderBy: { createdAt: "asc" }, select: { createdAt: true } }),
    prisma.permissionAuditLog.findFirst({ where: { workspaceId }, orderBy: { createdAt: "desc" }, select: { createdAt: true } })
  ])
  return {
    retentionDays,
    minRetentionDays: minAuditRetentionDays,
    maxRetentionDays: maxAuditRetentionDays,
    cutoff: cutoff.toISOString(),
    totalCount,
    expiredCount,
    retainedCount: totalCount - expiredCount,
    oldestCreatedAt: oldest?.createdAt.toISOString() ?? null,
    newestCreatedAt: newest?.createdAt.toISOString() ?? null
  }
}

export async function prunePermissionAuditRetention(requestUserId: string, workspaceId: string, input: PrunePermissionAuditRetentionInput = {}) {
  await requirePermission(requestUserId, workspaceId, "manage")
  const retention = await getPermissionAuditRetention(requestUserId, workspaceId, input)
  if (!input.confirm) return { retention, dryRun: true, deletedCount: 0 }
  const cutoff = new Date(retention.cutoff)
  const result = await prisma.$transaction(async (tx) => {
    const deleted = await tx.permissionAuditLog.deleteMany({ where: { workspaceId, createdAt: { lt: cutoff } } })
    await createPermissionActivity(tx, {
      workspaceId,
      actorId: requestUserId,
      action: "audit.retention.pruned",
      payload: {
        workspaceId,
        retentionDays: retention.retentionDays,
        cutoff: retention.cutoff,
        expiredCount: retention.expiredCount,
        deletedCount: deleted.count,
        before: {
          totalCount: retention.totalCount,
          expiredCount: retention.expiredCount,
          oldestCreatedAt: retention.oldestCreatedAt
        },
        after: {
          retainedCount: retention.retainedCount,
          deletedCount: deleted.count
        }
      } as Prisma.InputJsonObject
    })
    return deleted
  })
  const nextRetention = await getPermissionAuditRetention(requestUserId, workspaceId, input)
  return { retention: nextRetention, dryRun: false, deletedCount: result.count }
}

function csvCell(value: unknown) {
  const text = value === null || value === undefined ? "" : typeof value === "string" ? value : JSON.stringify(value)
  return `"${text.replace(/"/g, '""')}"`
}

export async function exportPermissionAuditCsv(requestUserId: string, workspaceId: string, filters: PermissionAuditFilters = {}) {
  await requirePermission(requestUserId, workspaceId, "manage")
  const items = await readPermissionAuditActivities(workspaceId, { ...filters, limit: Math.min(safeLimit(filters.limit ?? 200), 500) })
  const rows = [
    ["createdAt", "action", "actionLabel", "resourceType", "resourceId", "actorEmail", "actorName", "tableName", "payload"],
    ...items.map((activity) => [
      activity.createdAt.toISOString(),
      activity.action,
      actionLabels[activity.action] ?? activity.action,
      activity.resourceType,
      activity.resourceId ?? "",
      activity.actor.email,
      activity.actor.name ?? "",
      activity.table?.name ?? "",
      activity.payload
    ])
  ]
  return rows.map((row) => row.map(csvCell).join(",")).join("\n")
}
