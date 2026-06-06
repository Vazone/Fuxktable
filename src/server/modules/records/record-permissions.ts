import { Prisma, type DataRecord, type DataTable } from "@prisma/client"
import { forbidden } from "@/server/common/errors"
import { prisma } from "@/server/db/prisma"
import { can, getMembership, type Role } from "@/server/permissions/policy"
import { recordFilterRuleWhere, recordMatchesFilterRule } from "@/server/modules/records/record-filter-rule"
import { recordRuleForRole, type RecordRuleRole } from "@/server/modules/records/record-role-rules"
import { recordScopeSchema, type RecordScope } from "@/server/modules/records/record-scope"
import { effectiveTableActions, requireTablePermission } from "@/server/modules/tables/table-permissions"

export { recordScopeSchema, type RecordScope }

type TableScope = Pick<DataTable, "id" | "recordScope" | "recordOwnerFieldId" | "recordRule" | "recordRoleRules">
type RecordScopeRule = { recordScope: string; recordOwnerFieldId?: string | null; recordRule?: unknown }
type RecordScopeItem = Pick<DataRecord, "id" | "tableId" | "createdById" | "values">

function asValues(value: unknown): Record<string, unknown> {
  if (value && typeof value === "object" && !Array.isArray(value)) return value as Record<string, unknown>
  return {}
}

export async function canManageTableRecords(userId: string, tableId: string) {
  try {
    await requireTablePermission(userId, tableId, "manage")
    return true
  } catch {
    return false
  }
}

async function recordRuleRoleForUser(
  userId: string,
  table: Pick<DataTable, "id" | "visibility" | "importPolicy" | "exportPolicy" | "downloadPolicy" | "deletePolicy" | "copyPolicy" | "automationPolicy" | "sharePolicy" | "baseId"> & {
    base?: { workspaceId: string }
  }
): Promise<RecordRuleRole | null> {
  const workspaceId = table.base?.workspaceId
  if (!workspaceId) return null
  const membership = await getMembership(userId, workspaceId)
  if (!membership) return null
  const member = await prisma.tableMember.findUnique({ where: { tableId_userId: { tableId: table.id, userId } } })
  const actions = effectiveTableActions({
    workspaceRole: membership.role,
    tableVisibility: table.visibility,
    tableRole: member?.role ?? null,
    importPolicy: table.importPolicy,
    exportPolicy: table.exportPolicy,
    downloadPolicy: table.downloadPolicy,
    deletePolicy: table.deletePolicy,
    copyPolicy: table.copyPolicy,
    automationPolicy: table.automationPolicy,
    sharePolicy: table.sharePolicy
  })
  if (actions.includes("manage") || can(membership.role as Role, "manage") || member?.role === "manager") return "manager"
  if (actions.includes("update") || actions.includes("create") || member?.role === "editor") return "editor"
  if (actions.includes("read") || member?.role === "viewer") return "viewer"
  return null
}

async function recordRuleForUser(
  userId: string,
  table: TableScope &
    Pick<DataTable, "visibility" | "importPolicy" | "exportPolicy" | "downloadPolicy" | "deletePolicy" | "copyPolicy" | "automationPolicy" | "sharePolicy" | "baseId"> & {
      base?: { workspaceId: string }
    }
) {
  return recordRuleForRole(table, await recordRuleRoleForUser(userId, table))
}

export function recordOwnerValueIncludes(value: unknown, userId: string) {
  return Array.isArray(value) && value.some((item) => item === userId)
}

export function recordMatchesScope(userId: string, table: RecordScopeRule, record: RecordScopeItem) {
  if (table.recordScope === "creator") return record.createdById === userId
  if (table.recordScope === "ownerField") {
    if (!table.recordOwnerFieldId) return false
    return recordOwnerValueIncludes(asValues(record.values)[table.recordOwnerFieldId], userId)
  }
  if (table.recordScope === "filter") return recordMatchesRule(table.recordRule, record)
  return true
}

function recordMatchesRule(recordRule: unknown, record: RecordScopeItem) {
  return recordMatchesFilterRule(recordRule, asValues(record.values))
}

export async function recordWhereForUser(userId: string, tableId: string, action: "read" | "update" | "delete" | "export" | "download" = "read"): Promise<Prisma.DataRecordWhereInput> {
  const table = await requireTablePermission(userId, tableId, action)
  const baseWhere: Prisma.DataRecordWhereInput = { tableId, deletedAt: null }
  if (await canManageTableRecords(userId, tableId)) return baseWhere
  const rule = await recordRuleForUser(userId, table)
  if (rule.recordScope === "creator") return { ...baseWhere, createdById: userId }
  if (rule.recordScope === "ownerField") {
    if (!rule.recordOwnerFieldId) return { ...baseWhere, id: "__no_record_owner_field__" }
    return {
      ...baseWhere,
      values: {
        path: [rule.recordOwnerFieldId],
        array_contains: [userId]
      }
    }
  }
  if (rule.recordScope === "filter") return { ...baseWhere, ...recordFilterRuleWhere(rule.recordRule) }
  return baseWhere
}

export async function visibleRecordIdsForUser(userId: string, tableId: string, action: "read" | "update" | "delete" | "export" = "read") {
  const records = await prisma.dataRecord.findMany({
    where: await recordWhereForUser(userId, tableId, action),
    select: { id: true }
  })
  return records.map((record) => record.id)
}

export async function requireRecordScope(userId: string, record: RecordScopeItem, action: "read" | "update" | "delete" = "read") {
  await requireTablePermission(userId, record.tableId, action)
  if (await canManageTableRecords(userId, record.tableId)) return
  const table = await prisma.dataTable.findFirst({
    where: { id: record.tableId, deletedAt: null },
    include: { base: { select: { workspaceId: true } } }
  })
  if (!table || !recordMatchesScope(userId, await recordRuleForUser(userId, table), record)) throw forbidden()
}

export async function applyOwnerScopeForCreate(userId: string, tableId: string, values: Record<string, unknown>) {
  if (await canManageTableRecords(userId, tableId)) return values
  const table = await prisma.dataTable.findFirst({
    where: { id: tableId, deletedAt: null },
    include: { base: { select: { workspaceId: true } } }
  })
  if (!table) return values
  const rule = await recordRuleForUser(userId, table)
  if (rule.recordScope !== "ownerField" || !rule.recordOwnerFieldId) return values
  return {
    ...values,
    [rule.recordOwnerFieldId]: [userId]
  }
}

export async function assertOwnerFieldNotChangedByScopedUser(userId: string, tableId: string, values: Record<string, unknown>) {
  if (await canManageTableRecords(userId, tableId)) return
  const table = await prisma.dataTable.findFirst({
    where: { id: tableId, deletedAt: null },
    include: { base: { select: { workspaceId: true } } }
  })
  if (!table) return
  const rule = await recordRuleForUser(userId, table)
  if (rule.recordScope === "ownerField" && rule.recordOwnerFieldId && rule.recordOwnerFieldId in values) {
    throw forbidden("Only table managers can change the record owner field")
  }
}
