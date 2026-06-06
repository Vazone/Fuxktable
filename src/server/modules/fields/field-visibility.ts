import type { DataRecord, Field } from "@prisma/client"
import { prisma } from "@/server/db/prisma"
import { can, getMembership, type Role } from "@/server/permissions/policy"
import { requireTablePermission } from "@/server/modules/tables/table-permissions"
import { formulaReferences } from "@/server/modules/records/formula"

type FieldLike = Pick<Field, "id" | "name" | "type" | "tableId" | "config" | "visibility" | "isRequired" | "sortOrder">
type RecordWithValues = Omit<DataRecord, "values"> & { values: Record<string, unknown> }
type FieldReadRole = "viewer" | "editor" | "manager"
type FieldAction = "read" | "update" | "manage"
type FieldPolicyValue = { canRead: boolean; canUpdate: boolean; canManage: boolean }

function configObject(field: FieldLike) {
  return field.config && typeof field.config === "object" && !Array.isArray(field.config) ? (field.config as Record<string, unknown>) : {}
}

function stringConfig(field: FieldLike, key: string) {
  const value = configObject(field)[key]
  return typeof value === "string" && value ? value : undefined
}

async function canManageTable(userId: string, tableId: string) {
  try {
    await requireTablePermission(userId, tableId, "manage")
    return true
  } catch {
    return false
  }
}

async function tableReadRoleForUser(userId: string, tableId: string): Promise<FieldReadRole | null> {
  const table = await prisma.dataTable.findFirst({
    where: { id: tableId, deletedAt: null },
    select: {
      visibility: true,
      base: { select: { workspaceId: true } }
    }
  })
  if (!table) return null
  const membership = await getMembership(userId, table.base.workspaceId)
  if (!membership) return null
  const tableMember = await prisma.tableMember.findUnique({ where: { tableId_userId: { tableId, userId } } })
  if (can(membership.role as Role, "manage") || tableMember?.role === "manager") return "manager"
  if (tableMember?.role === "editor") return "editor"
  if (tableMember?.role === "viewer") return "viewer"
  if (table.visibility === "private") return null
  if (can(membership.role as Role, "update")) return "editor"
  if (can(membership.role as Role, "read")) return "viewer"
  return null
}

function defaultFieldPolicy(field: FieldLike, role: FieldReadRole): FieldPolicyValue {
  if (role === "manager") return { canRead: true, canUpdate: true, canManage: true }
  if (field.visibility === "private") return { canRead: false, canUpdate: false, canManage: false }
  if (role === "editor") return { canRead: true, canUpdate: true, canManage: false }
  return { canRead: true, canUpdate: false, canManage: false }
}

function policyMap(rows: Array<{ fieldId: string; role: string; canRead: boolean; canUpdate: boolean; canManage: boolean }>) {
  const map = new Map<string, Map<string, FieldPolicyValue>>()
  for (const row of rows) {
    const item = map.get(row.fieldId) ?? new Map<string, FieldPolicyValue>()
    item.set(row.role, { canRead: row.canRead, canUpdate: row.canUpdate, canManage: row.canManage })
    map.set(row.fieldId, item)
  }
  return map
}

async function readPoliciesForFields(fieldIds: string[]) {
  if (fieldIds.length === 0) return new Map<string, Map<string, FieldPolicyValue>>()
  const rows = await prisma.fieldRolePolicy.findMany({
    where: { fieldId: { in: fieldIds } },
    select: { fieldId: true, role: true, canRead: true, canUpdate: true, canManage: true }
  })
  return policyMap(rows)
}

function fieldAllowsRole(field: FieldLike, role: FieldReadRole | null, policies: Map<string, Map<string, FieldPolicyValue>>, action: FieldAction) {
  if (!role) return false
  if (role === "manager") return true
  const policy = policies.get(field.id)
  const value = policy && policy.size > 0 ? policy.get(role) ?? { canRead: false, canUpdate: false, canManage: false } : defaultFieldPolicy(field, role)
  if (action === "manage") return value.canManage && value.canRead
  if (action === "update") return value.canUpdate && value.canRead
  return value.canRead
}

async function canReadField(userId: string, tableId: string, fieldId: string) {
  try {
    await requireTablePermission(userId, tableId, "read")
  } catch {
    return false
  }
  const role = await tableReadRoleForUser(userId, tableId)
  if (role === "manager") return true
  const field = await prisma.field.findFirst({ where: { id: fieldId, tableId, deletedAt: null } })
  if (!field) return false
  const policies = await readPoliciesForFields([fieldId])
  return fieldAllowsRole(field, role, policies, "read")
}

function formulaIsSafe(field: FieldLike, safeIds: Set<string>, fields: FieldLike[]) {
  const expression = stringConfig(field, "formulaExpression")
  if (!expression) return true
  try {
    const refs = formulaReferences(expression)
    return refs.every((ref) => {
      const referencedField = fields.find((item) => item.id === ref || item.name === ref)
      return referencedField ? safeIds.has(referencedField.id) : false
    })
  } catch {
    return false
  }
}

function storesUserValue(field: FieldLike) {
  return field.type !== "lookup" && field.type !== "rollup" && field.type !== "formula"
}

async function computedFieldIsSafe(userId: string, field: FieldLike, safeIds: Set<string>, fields: FieldLike[]) {
  if (field.type === "formula") return formulaIsSafe(field, safeIds, fields)
  if (field.type !== "lookup" && field.type !== "rollup") return true

  const relationField = fields.find((item) => item.id === stringConfig(field, "relationFieldId"))
  if (!relationField || !safeIds.has(relationField.id)) return false

  const linkedTableId = stringConfig(relationField, "linkedTableId")
  if (!linkedTableId) return false
  const targetFieldId = field.type === "lookup" ? stringConfig(field, "lookupFieldId") : stringConfig(field, "rollupFieldId")
  if (!targetFieldId) return field.type === "rollup" && stringConfig(field, "rollupFunction") === "count"
  return canReadField(userId, linkedTableId, targetFieldId)
}

export async function visibleFieldsForUser<T extends FieldLike = Field>(userId: string, tableId: string, fields?: T[]): Promise<T[]> {
  const allFields =
    fields ??
    ((await prisma.field.findMany({
      where: { tableId, deletedAt: null },
      orderBy: { sortOrder: "asc" }
    })) as unknown as T[])
  if (await canManageTable(userId, tableId)) return allFields

  const role = await tableReadRoleForUser(userId, tableId)
  const policies = await readPoliciesForFields(allFields.map((field) => field.id))
  const safeIds = new Set(allFields.filter((field) => fieldAllowsRole(field, role, policies, "read")).map((field) => field.id))
  let changed = true
  while (changed) {
    changed = false
    for (const field of allFields) {
      if (!safeIds.has(field.id)) continue
      if (!(await computedFieldIsSafe(userId, field, safeIds, allFields))) {
        safeIds.delete(field.id)
        changed = true
      }
    }
  }
  return allFields.filter((field) => safeIds.has(field.id))
}

export async function writableFieldsForUser<T extends FieldLike = Field>(userId: string, tableId: string, fields?: T[]): Promise<T[]> {
  const allFields =
    fields ??
    ((await prisma.field.findMany({
      where: { tableId, deletedAt: null },
      orderBy: { sortOrder: "asc" }
    })) as unknown as T[])
  const role = await tableReadRoleForUser(userId, tableId)
  const policies = await readPoliciesForFields(allFields.map((field) => field.id))
  return allFields.filter((field) => storesUserValue(field) && fieldAllowsRole(field, role, policies, "update"))
}

export async function manageableFieldsForUser<T extends FieldLike = Field>(userId: string, tableId: string, fields?: T[]): Promise<T[]> {
  const allFields =
    fields ??
    ((await prisma.field.findMany({
      where: { tableId, deletedAt: null },
      orderBy: { sortOrder: "asc" }
    })) as unknown as T[])
  if (await canManageTable(userId, tableId)) return allFields
  try {
    await requireTablePermission(userId, tableId, "update")
  } catch {
    return []
  }
  const role = await tableReadRoleForUser(userId, tableId)
  const policies = await readPoliciesForFields(allFields.map((field) => field.id))
  return allFields.filter((field) => fieldAllowsRole(field, role, policies, "manage"))
}

export async function canManageFieldPolicyForUser(userId: string, field: FieldLike) {
  return (await manageableFieldsForUser(userId, field.tableId, [field])).some((item) => item.id === field.id)
}

export function stripRecordValuesForFields<T extends RecordWithValues>(record: T, fields: Array<Pick<Field, "id">>): T {
  const visibleIds = new Set(fields.map((field) => field.id))
  const values = Object.fromEntries(Object.entries(record.values).filter(([fieldId]) => visibleIds.has(fieldId)))
  return { ...record, values }
}

export function stripRecordsValuesForFields<T extends RecordWithValues>(records: T[], fields: Array<Pick<Field, "id">>) {
  return records.map((record) => stripRecordValuesForFields(record, fields))
}
