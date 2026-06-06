import { z } from "zod"
import { Prisma } from "@prisma/client"
import { badRequest, forbidden, notFound } from "@/server/common/errors"
import { jsonObject } from "@/server/common/json"
import { prisma } from "@/server/db/prisma"
import { can, getMembership, type Action, type Role } from "@/server/permissions/policy"
import { wouldLeaveWithoutManager } from "@/server/modules/members/manager-guard"
import { createPermissionActivity } from "@/server/modules/permissions/permission-audit"
import { flattenRecordFilterConditions, recordFilterRuleSchema } from "@/server/modules/records/record-filter-rule"
import { normalizeRecordRoleRulesForStorage, recordRoleRulesSchema } from "@/server/modules/records/record-role-rules"
import { recordScopeSchema } from "@/server/modules/records/record-scope"
import { getTableWithWorkspace } from "@/server/modules/tables/resource"

const tableMemberRoles = ["manager", "editor", "viewer"] as const
type TableMemberRole = (typeof tableMemberRoles)[number]

const tableRolePolicy: Record<TableMemberRole, Action[]> = {
  manager: ["read", "create", "update", "delete", "manage", "import", "export", "download", "copy", "automate", "share"],
  editor: ["read", "create", "update", "delete", "import", "export", "download", "copy"],
  viewer: ["read", "export", "download"]
}
const workspaceRoles = ["owner", "admin", "editor", "viewer"] as const

export const updateTableAccessSchema = z.object({
  visibility: z.enum(["workspace", "private"]).optional(),
  recordScope: recordScopeSchema.optional(),
  recordOwnerFieldId: z.string().min(1).nullable().optional(),
  recordRule: recordFilterRuleSchema.nullable().optional(),
  recordRoleRules: recordRoleRulesSchema.optional(),
  importPolicy: z.enum(["members", "managers", "disabled"]).optional(),
  exportPolicy: z.enum(["members", "managers", "disabled"]).optional(),
  downloadPolicy: z.enum(["members", "managers", "disabled"]).optional(),
  deletePolicy: z.enum(["members", "managers", "disabled"]).optional(),
  copyPolicy: z.enum(["members", "managers", "disabled"]).optional(),
  automationPolicy: z.enum(["managers", "disabled"]).optional(),
  sharePolicy: z.enum(["managers", "disabled"]).optional()
})

export const upsertTableMemberSchema = z.object({
  email: z.string().trim().email(),
  role: z.enum(tableMemberRoles).default("viewer")
})

export const removeTableMemberSchema = z
  .object({
    email: z.string().trim().email().optional(),
    userId: z.string().min(1).optional()
  })
  .refine((input) => Boolean(input.email || input.userId), "email or userId is required")

function tableCan(role: string, action: Action) {
  return tableMemberRoles.includes(role as TableMemberRole) && tableRolePolicy[role as TableMemberRole].includes(action)
}

export function tableRoleActions(role: string | undefined) {
  return role && tableMemberRoles.includes(role as TableMemberRole) ? tableRolePolicy[role as TableMemberRole] : []
}

export function effectiveTableActions(input: {
  workspaceRole: string
  tableVisibility: string
  tableRole?: string | null
  importPolicy?: string | null
  exportPolicy?: string | null
  downloadPolicy?: string | null
  deletePolicy?: string | null
  copyPolicy?: string | null
  automationPolicy?: string | null
  sharePolicy?: string | null
}) {
  const actions = new Set<Action>()
  const workspaceRole = workspaceRoles.includes(input.workspaceRole as Role) ? (input.workspaceRole as Role) : undefined
  if (workspaceRole && can(workspaceRole, "manage")) {
    for (const action of ["read", "create", "update", "delete", "manage", "import", "export", "download", "copy", "automate", "share"] as Action[]) actions.add(action)
  } else if (workspaceRole && input.tableVisibility !== "private") {
    for (const action of ["read", "create", "update", "delete", "manage", "import", "export", "download", "copy", "automate", "share"] as Action[]) {
      if (can(workspaceRole, action)) actions.add(action)
    }
  }
  for (const action of tableRoleActions(input.tableRole ?? undefined)) actions.add(action)
  const managesTable = actions.has("manage")
  if (!tablePolicyAllows("import", input, actions.has("import"), managesTable)) actions.delete("import")
  if (!tablePolicyAllows("export", input, actions.has("export"), managesTable)) actions.delete("export")
  if (!tablePolicyAllows("download", input, actions.has("download"), managesTable)) actions.delete("download")
  if (!tablePolicyAllows("delete", input, actions.has("delete"), managesTable)) actions.delete("delete")
  if (!tablePolicyAllows("copy", input, actions.has("copy"), managesTable)) actions.delete("copy")
  if (!tablePolicyAllows("automate", input, actions.has("automate"), managesTable)) actions.delete("automate")
  if (!tablePolicyAllows("share", input, actions.has("share"), managesTable)) actions.delete("share")
  return [...actions]
}

function tablePolicyAllows(
  action: Action,
  table: {
    importPolicy?: string | null
    exportPolicy?: string | null
    downloadPolicy?: string | null
    deletePolicy?: string | null
    copyPolicy?: string | null
    automationPolicy?: string | null
    sharePolicy?: string | null
  },
  baseAllowed: boolean,
  managesTable: boolean
) {
  if (!baseAllowed) return false
  if (action === "import") {
    const policy = table.importPolicy ?? "members"
    if (policy === "disabled") return false
    if (policy === "managers") return managesTable
  }
  if (action === "export") {
    const policy = table.exportPolicy ?? "members"
    if (policy === "disabled") return false
    if (policy === "managers") return managesTable
  }
  if (action === "download") {
    const policy = table.downloadPolicy ?? "members"
    if (policy === "disabled") return false
    if (policy === "managers") return managesTable
  }
  if (action === "delete") {
    const policy = table.deletePolicy ?? "members"
    if (policy === "disabled") return false
    if (policy === "managers") return managesTable
  }
  if (action === "copy") {
    const policy = table.copyPolicy ?? "managers"
    if (policy === "disabled") return false
    if (policy === "managers") return managesTable
  }
  if (action === "automate") {
    const policy = table.automationPolicy ?? "managers"
    if (policy === "disabled") return false
    if (policy === "managers") return managesTable
  }
  if (action === "share") {
    const policy = table.sharePolicy ?? "managers"
    if (policy === "disabled") return false
    if (policy === "managers") return managesTable
  }
  return true
}

export async function visibleTableWhere(userId: string, workspaceId: string): Promise<Prisma.DataTableWhereInput> {
  const membership = await getMembership(userId, workspaceId)
  if (!membership) throw forbidden()
  if (can(membership.role, "manage")) return { deletedAt: null }
  return {
    deletedAt: null,
    OR: [{ visibility: "workspace" }, { members: { some: { userId } } }]
  }
}

export async function requireTablePermission(userId: string, tableId: string, action: Action) {
  const table = await getTableWithWorkspace(tableId)
  const membership = await getMembership(userId, table.base.workspaceId)
  if (!membership) throw forbidden()

  const managesTable = can(membership.role, "manage")
  const member = await prisma.tableMember.findUnique({
    where: {
      tableId_userId: {
        tableId,
        userId
      }
    }
  })
  const explicitManager = member?.role === "manager"
  const canManageThisTable = managesTable || explicitManager
  if (managesTable && tablePolicyAllows(action, table, true, canManageThisTable)) return table
  if (table.visibility !== "private" && tablePolicyAllows(action, table, can(membership.role, action), canManageThisTable)) return table
  if (member && tablePolicyAllows(action, table, tableCan(member.role, action), canManageThisTable)) return table
  throw forbidden()
}

export async function updateTableAccess(userId: string, tableId: string, input: z.infer<typeof updateTableAccessSchema>) {
  const table = await requireTablePermission(userId, tableId, "manage")
  const before = {
    visibility: table.visibility,
    recordScope: table.recordScope,
    recordOwnerFieldId: table.recordOwnerFieldId,
    recordRule: table.recordRule,
    recordRoleRules: table.recordRoleRules,
    importPolicy: table.importPolicy,
    exportPolicy: table.exportPolicy,
    downloadPolicy: table.downloadPolicy,
    deletePolicy: table.deletePolicy,
    copyPolicy: table.copyPolicy,
    automationPolicy: table.automationPolicy,
    sharePolicy: table.sharePolicy
  }
  const nextRecordScope = input.recordScope ?? table.recordScope
  const nextOwnerFieldId = input.recordOwnerFieldId === undefined ? table.recordOwnerFieldId : input.recordOwnerFieldId
  const nextRecordRule = input.recordRule === undefined ? table.recordRule : input.recordRule
  const nextRecordRoleRules = input.recordRoleRules === undefined ? normalizeRecordRoleRulesForStorage(table.recordRoleRules) : normalizeRecordRoleRulesForStorage(input.recordRoleRules)
  const fields = await prisma.field.findMany({ where: { tableId, deletedAt: null }, select: { id: true, type: true } })
  const fieldIds = new Set(fields.map((field) => field.id))
  const userFieldIds = new Set(fields.filter((field) => field.type === "user").map((field) => field.id))
  const assertRecordRuleReferences = (recordRule: unknown, label: string) => {
    const parsed = recordFilterRuleSchema.parse(recordRule ?? { operator: "and", conditions: [] })
    const conditions = flattenRecordFilterConditions(parsed)
    if (conditions.length === 0) throw badRequest(`${label} conditions are required`)
    if (conditions.some((condition) => !fieldIds.has(condition.fieldId))) throw badRequest(`${label} can only reference fields in this table`)
    return parsed
  }
  if (nextRecordScope === "ownerField") {
    if (!nextOwnerFieldId) throw badRequest("recordOwnerFieldId is required when recordScope is ownerField")
    if (!userFieldIds.has(nextOwnerFieldId)) throw badRequest("recordOwnerFieldId must point to a user field in this table")
  }
  let normalizedRecordRule = recordFilterRuleSchema.parse(nextRecordRule ?? { operator: "and", conditions: [] })
  if (nextRecordScope === "filter") {
    normalizedRecordRule = assertRecordRuleReferences(nextRecordRule, "recordRule")
  }
  for (const [role, rule] of Object.entries(nextRecordRoleRules)) {
    if (rule.recordScope === "ownerField") {
      if (!rule.recordOwnerFieldId) throw badRequest(`${role} record owner field is required`)
      if (!userFieldIds.has(rule.recordOwnerFieldId)) throw badRequest(`${role} record owner field must point to a user field in this table`)
    }
    if (rule.recordScope === "filter") {
      assertRecordRuleReferences(rule.recordRule, `${role} record rule`)
    }
  }
  return prisma.$transaction(async (tx) => {
    const updated = await tx.dataTable.update({
      where: { id: tableId },
      data: {
        visibility: input.visibility,
        recordScope: input.recordScope,
        recordOwnerFieldId: nextRecordScope === "ownerField" ? nextOwnerFieldId : null,
        recordRule: nextRecordScope === "filter" ? (normalizedRecordRule as Prisma.InputJsonObject) : {},
        recordRoleRules: input.recordRoleRules === undefined ? undefined : (nextRecordRoleRules as Prisma.InputJsonObject),
        importPolicy: input.importPolicy,
        exportPolicy: input.exportPolicy,
        downloadPolicy: input.downloadPolicy,
        deletePolicy: input.deletePolicy,
        copyPolicy: input.copyPolicy,
        automationPolicy: input.automationPolicy,
        sharePolicy: input.sharePolicy
      },
      include: {
        members: {
          include: { user: { select: { id: true, email: true, name: true, avatarUrl: true } } },
          orderBy: { createdAt: "asc" }
        }
      }
    })
    await createPermissionActivity(tx, {
      workspaceId: table.base.workspaceId,
      tableId,
      actorId: userId,
      action: "table.access.updated",
      payload: jsonObject({
        tableId,
        visibility: input.visibility,
        recordScope: input.recordScope,
        recordOwnerFieldId: nextRecordScope === "ownerField" ? nextOwnerFieldId : null,
        recordRule: input.recordRule,
        recordRoleRules: input.recordRoleRules === undefined ? undefined : nextRecordRoleRules,
        importPolicy: input.importPolicy,
        exportPolicy: input.exportPolicy,
        downloadPolicy: input.downloadPolicy,
        deletePolicy: input.deletePolicy,
        copyPolicy: input.copyPolicy,
        automationPolicy: input.automationPolicy,
        sharePolicy: input.sharePolicy,
        before,
        after: {
          visibility: updated.visibility,
          recordScope: updated.recordScope,
          recordOwnerFieldId: updated.recordOwnerFieldId,
          recordRule: updated.recordRule,
          recordRoleRules: updated.recordRoleRules,
          importPolicy: updated.importPolicy,
          exportPolicy: updated.exportPolicy,
          downloadPolicy: updated.downloadPolicy,
          deletePolicy: updated.deletePolicy,
          copyPolicy: updated.copyPolicy,
          automationPolicy: updated.automationPolicy,
          sharePolicy: updated.sharePolicy
        }
      })
    })
    return updated
  })
}

export async function upsertTableMember(userId: string, tableId: string, input: z.infer<typeof upsertTableMemberSchema>) {
  const table = await requireTablePermission(userId, tableId, "manage")
  const targetUser = await prisma.user.findUnique({ where: { email: input.email } })
  if (!targetUser) throw notFound("User not found")
  const targetMembership = await getMembership(targetUser.id, table.base.workspaceId)
  if (!targetMembership) throw badRequest("User must be a workspace member before being added to a table")

  return prisma.$transaction(async (tx) => {
    const existing = await tx.tableMember.findUnique({
      where: {
        tableId_userId: {
          tableId,
          userId: targetUser.id
        }
      }
    })
    if (existing?.role === "manager" && input.role !== "manager") {
      const managerCount = await tx.tableMember.count({ where: { tableId, role: "manager" } })
      if (wouldLeaveWithoutManager({ currentRole: existing.role, nextRole: input.role, managerCount })) {
        throw badRequest("At least one table manager is required")
      }
    }
    const member = await tx.tableMember.upsert({
      where: {
        tableId_userId: {
          tableId,
          userId: targetUser.id
        }
      },
      update: { role: input.role },
      create: {
        tableId,
        userId: targetUser.id,
        role: input.role
      },
      include: { user: { select: { id: true, email: true, name: true, avatarUrl: true } } }
    })
    await createPermissionActivity(tx, {
      workspaceId: table.base.workspaceId,
      tableId,
      actorId: userId,
      action: "table.member.upserted",
      payload: jsonObject({
        tableId,
        memberUserId: targetUser.id,
        email: targetUser.email,
        role: input.role,
        before: existing ? { role: existing.role } : null,
        after: { role: input.role }
      })
    })
    return member
  })
}

export async function removeTableMember(userId: string, tableId: string, input: z.infer<typeof removeTableMemberSchema>) {
  const table = await requireTablePermission(userId, tableId, "manage")
  const targetUser = input.userId
    ? await prisma.user.findUnique({ where: { id: input.userId } })
    : await prisma.user.findUnique({ where: { email: input.email } })
  if (!targetUser) throw notFound("User not found")

  return prisma.$transaction(async (tx) => {
    const member = await tx.tableMember.findUnique({
      where: {
        tableId_userId: {
          tableId,
          userId: targetUser.id
        }
      }
    })
    if (!member) return { ok: true, removed: false, memberUserId: targetUser.id }
    if (member.role === "manager") {
      const managerCount = await tx.tableMember.count({ where: { tableId, role: "manager" } })
      if (managerCount <= 1) throw badRequest("At least one table manager is required")
    }
    await tx.tableMember.delete({
      where: {
        tableId_userId: {
          tableId,
          userId: targetUser.id
        }
      }
    })
    await createPermissionActivity(tx, {
      workspaceId: table.base.workspaceId,
      tableId,
      actorId: userId,
      action: "table.member.removed",
      payload: jsonObject({ tableId, memberUserId: targetUser.id, email: targetUser.email, role: member.role, before: { role: member.role }, after: null })
    })
    return { ok: true, removed: true, memberUserId: targetUser.id, role: member.role }
  })
}
