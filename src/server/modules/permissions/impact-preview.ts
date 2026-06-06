import { z } from "zod"
import { Prisma } from "@prisma/client"
import { badRequest } from "@/server/common/errors"
import { prisma } from "@/server/db/prisma"
import { can, requirePermission, type Action, type Role } from "@/server/permissions/policy"
import { recordFilterRuleSchema, recordFilterRuleWhere } from "@/server/modules/records/record-filter-rule"
import { normalizeRecordRoleRulesForStorage, recordRuleForRole } from "@/server/modules/records/record-role-rules"
import { effectiveTableActions } from "@/server/modules/tables/table-permissions"

const fieldRoleSchema = z.enum(["viewer", "editor", "manager"])
const fieldRoles = ["viewer", "editor", "manager"] as const

const tableImpactSchema = z.object({
  userId: z.string().min(1),
  tableId: z.string().min(1),
  tableAccess: z.object({
    visibility: z.enum(["workspace", "private"]).optional(),
    recordScope: z.enum(["workspace", "creator", "ownerField", "filter"]).optional(),
    recordOwnerFieldId: z.string().min(1).nullable().optional(),
    recordRule: recordFilterRuleSchema.nullable().optional(),
    recordRoleRules: z.unknown().optional(),
    importPolicy: z.enum(["members", "managers", "disabled"]).optional(),
    exportPolicy: z.enum(["members", "managers", "disabled"]).optional(),
    downloadPolicy: z.enum(["members", "managers", "disabled"]).optional(),
    deletePolicy: z.enum(["members", "managers", "disabled"]).optional(),
    copyPolicy: z.enum(["members", "managers", "disabled"]).optional(),
    automationPolicy: z.enum(["managers", "disabled"]).optional(),
    sharePolicy: z.enum(["managers", "disabled"]).optional()
  })
})

const tableMemberImpactSchema = z.object({
  userId: z.string().min(1),
  tableId: z.string().min(1),
  role: z.enum(["manager", "editor", "viewer", "none"])
})

const fieldImpactSchema = z.object({
  userId: z.string().min(1),
  tableId: z.string().min(1),
  fieldId: z.string().min(1),
  fieldAccess: z.object({
    visibility: z.enum(["workspace", "private"]).optional(),
    readRoles: z.array(fieldRoleSchema).nullable().optional(),
    updateRoles: z.array(fieldRoleSchema).nullable().optional(),
    manageRoles: z.array(fieldRoleSchema).nullable().optional(),
    isRequired: z.boolean().optional()
  })
})

const viewImpactSchema = z.object({
  userId: z.string().min(1),
  tableId: z.string().min(1),
  viewId: z.string().min(1),
  visibility: z.enum(["workspace", "private"])
})

const appAccessImpactSchema = z.object({
  userId: z.string().min(1),
  appId: z.string().min(1),
  appAccess: z
    .object({
      visibility: z.enum(["workspace", "private"]).optional(),
      dashboardPolicy: z.enum(["members", "managers", "disabled"]).optional(),
      pageCopyPolicy: z.enum(["managers", "disabled"]).optional()
    })
    .refine((input) => input.visibility !== undefined || input.dashboardPolicy !== undefined || input.pageCopyPolicy !== undefined, "visibility, dashboardPolicy or pageCopyPolicy is required")
})

const appMemberImpactSchema = z.object({
  userId: z.string().min(1),
  appId: z.string().min(1),
  role: z.enum(["manager", "editor", "viewer", "none"])
})

const memberRemovalImpactSchema = z.object({
  userId: z.string().min(1)
})

const workspaceRoleChangeImpactSchema = z.object({
  userId: z.string().min(1),
  role: z.enum(["admin", "editor", "viewer"])
})

export const permissionImpactSchema = z.object({
  type: z.enum(["appAccess", "appMember", "tableAccess", "tableMember", "fieldAccess", "viewAccess", "memberRemoval", "workspaceRoleChange"]),
  app: appAccessImpactSchema.optional(),
  appMember: appMemberImpactSchema.optional(),
  table: tableImpactSchema.optional(),
  tableMember: tableMemberImpactSchema.optional(),
  field: fieldImpactSchema.optional(),
  view: viewImpactSchema.optional(),
  member: memberRemovalImpactSchema.optional(),
  workspaceRole: workspaceRoleChangeImpactSchema.optional()
})

type FieldPolicyLike = { role: string; canRead: boolean; canUpdate?: boolean; canManage?: boolean }
type FieldLike = { id: string; type: string; visibility: string; isRequired: boolean; rolePolicies: FieldPolicyLike[] }
type TableLike = {
  id: string
  visibility: string
  recordScope: string
  recordOwnerFieldId: string | null
  recordRule: Prisma.JsonValue
  recordRoleRules: Prisma.JsonValue
  importPolicy: string
  exportPolicy: string
  downloadPolicy: string
  deletePolicy: string
  copyPolicy: string
  automationPolicy: string
  sharePolicy: string
  members: Array<{ userId: string; role: string }>
  fields: FieldLike[]
  views: Array<{ id: string; visibility: string }>
}
type AppLike = { visibility: string; dashboardPolicy?: string | null; pageCopyPolicy?: string | null; members: Array<{ userId: string; role: string }> }
type AppImpactSnapshot = { visible: boolean; actions: string[] }
type WorkspaceRoleImpactSnapshot = {
  workspaceRole: string
  workspaceActions: Action[]
  apps: { visible: number; manageable: number; copyable: number; dashboard: number; total: number }
  tables: {
    visible: number
    manageable: number
    importable: number
    exportable: number
    downloadable: number
    deletable: number
    copyable: number
    automatable: number
    shareable: number
    total: number
  }
  fields: { visible: number; editable: number; manageable: number; total: number }
  records: { visible: number; total: number }
}

function tableRoleFromActions(actions: Action[]) {
  if (actions.includes("manage")) return "manager"
  if (actions.includes("update") || actions.includes("create")) return "editor"
  if (actions.includes("read")) return "viewer"
  return null
}

function workspaceActions(role: string) {
  if (!["owner", "admin", "editor", "viewer"].includes(role)) return []
  return (["read", "create", "update", "delete", "manage", "import", "export", "download", "copy", "automate", "share"] as Action[]).filter((action) => can(role as Role, action))
}

function appActionSet(input: { workspaceRole: string; app: AppLike; userId: string }) {
  const actions = new Set<"read" | "manage" | "copy" | "dashboard">()
  const appRole = input.app.members.find((member) => member.userId === input.userId)?.role ?? null
  const managesApp = input.workspaceRole === "owner" || input.workspaceRole === "admin" || appRole === "manager"
  if (input.workspaceRole === "owner" || input.workspaceRole === "admin") {
    actions.add("read")
    actions.add("manage")
  } else if (input.app.visibility !== "private") {
    actions.add("read")
  }
  if (appRole === "manager") {
    actions.add("read")
    actions.add("manage")
  } else if (appRole === "editor" || appRole === "viewer") {
    actions.add("read")
  }
  if (actions.has("read")) actions.add("dashboard")
  const dashboardPolicy = input.app.dashboardPolicy ?? "members"
  if (dashboardPolicy === "disabled" || (dashboardPolicy === "managers" && !actions.has("manage"))) actions.delete("dashboard")
  const pageCopyPolicy = input.app.pageCopyPolicy ?? "managers"
  if (pageCopyPolicy !== "disabled" && managesApp) actions.add("copy")
  return [...actions]
}

function appSnapshot(input: { workspaceRole: string; app: AppLike; userId: string }): AppImpactSnapshot {
  const actions = appActionSet(input)
  return {
    visible: actions.includes("read"),
    actions
  }
}

function fieldAllowsRole(field: FieldLike, role: string | null) {
  if (!role) return false
  if (role === "manager") return true
  if (field.rolePolicies.length > 0) return field.rolePolicies.some((policy) => policy.role === role && policy.canRead)
  return field.visibility !== "private"
}

function fieldAllowsUpdate(field: FieldLike, role: string | null) {
  if (!role) return false
  if (field.type === "lookup" || field.type === "rollup" || field.type === "formula") return false
  if (role === "manager") return true
  if (field.rolePolicies.length > 0) return field.rolePolicies.some((policy) => policy.role === role && policy.canRead && policy.canUpdate)
  return field.visibility !== "private" && role === "editor"
}

function fieldAllowsManage(field: FieldLike, role: string | null) {
  if (!role) return false
  if (role === "manager") return true
  if (field.rolePolicies.length > 0) return field.rolePolicies.some((policy) => policy.role === role && policy.canRead && policy.canManage)
  return false
}

function recordWhereForTable(table: Pick<TableLike, "id" | "recordScope" | "recordOwnerFieldId" | "recordRule" | "recordRoleRules">, userId: string, managesTable: boolean, role: string | null): Prisma.DataRecordWhereInput {
  const baseWhere: Prisma.DataRecordWhereInput = { tableId: table.id, deletedAt: null }
  if (managesTable) return baseWhere
  const rule = recordRuleForRole(table, role === "viewer" || role === "editor" || role === "manager" ? role : null)
  if (rule.recordScope === "creator") return { ...baseWhere, createdById: userId }
  if (rule.recordScope === "ownerField") {
    if (!rule.recordOwnerFieldId) return { ...baseWhere, id: "__no_record_owner_field__" }
    return { ...baseWhere, values: { path: [rule.recordOwnerFieldId], array_contains: [userId] } }
  }
  if (rule.recordScope === "filter") return { ...baseWhere, ...recordFilterRuleWhere(rule.recordRule) }
  return baseWhere
}

async function tableSnapshot(input: { workspaceRole: string; userId: string; table: TableLike }) {
  const tableRole = input.table.members.find((member) => member.userId === input.userId)?.role ?? null
  const actions = effectiveTableActions({
    workspaceRole: input.workspaceRole,
    tableVisibility: input.table.visibility,
    tableRole,
    importPolicy: input.table.importPolicy,
    exportPolicy: input.table.exportPolicy,
    downloadPolicy: input.table.downloadPolicy,
    deletePolicy: input.table.deletePolicy,
    copyPolicy: input.table.copyPolicy,
    automationPolicy: input.table.automationPolicy,
    sharePolicy: input.table.sharePolicy
  })
  const visible = actions.includes("read")
  const role = tableRoleFromActions(actions)
  const [totalRecords, visibleRecords] = await Promise.all([
    prisma.dataRecord.count({ where: { tableId: input.table.id, deletedAt: null } }),
    visible ? prisma.dataRecord.count({ where: recordWhereForTable(input.table, input.userId, actions.includes("manage"), role) }) : Promise.resolve(0)
  ])
  const visibleFields = visible ? input.table.fields.filter((field) => fieldAllowsRole(field, role)).length : 0
  const editableFields = actions.includes("update") ? input.table.fields.filter((field) => fieldAllowsUpdate(field, role)).length : 0
  const manageableFields = actions.includes("update") ? input.table.fields.filter((field) => fieldAllowsManage(field, role)).length : 0
  const visibleViews = visible ? input.table.views.filter((view) => view.visibility !== "private" || actions.includes("manage")).length : 0
  return {
    visible,
    actions,
    fields: { visible: visibleFields, editable: editableFields, manageable: manageableFields, total: input.table.fields.length },
    views: { visible: visibleViews, total: input.table.views.length },
    records: { visible: visibleRecords, total: totalRecords }
  }
}

async function workspaceRoleSnapshot(input: { workspaceRole: string; userId: string; apps: AppLike[]; tables: TableLike[] }): Promise<WorkspaceRoleImpactSnapshot> {
  const appSnapshots = input.apps.map((app) => appActionSet({ workspaceRole: input.workspaceRole, userId: input.userId, app }))
  const tableSnapshots = await Promise.all(input.tables.map((table) => tableSnapshot({ workspaceRole: input.workspaceRole, userId: input.userId, table })))
  return {
    workspaceRole: input.workspaceRole,
    workspaceActions: workspaceActions(input.workspaceRole),
    apps: {
      visible: appSnapshots.filter((actions) => actions.includes("read")).length,
      manageable: appSnapshots.filter((actions) => actions.includes("manage")).length,
      copyable: appSnapshots.filter((actions) => actions.includes("copy")).length,
      dashboard: appSnapshots.filter((actions) => actions.includes("dashboard")).length,
      total: input.apps.length
    },
    tables: {
      visible: tableSnapshots.filter((table) => table.visible).length,
      manageable: tableSnapshots.filter((table) => table.actions.includes("manage")).length,
      importable: tableSnapshots.filter((table) => table.actions.includes("import")).length,
      exportable: tableSnapshots.filter((table) => table.actions.includes("export")).length,
      downloadable: tableSnapshots.filter((table) => table.actions.includes("download")).length,
      deletable: tableSnapshots.filter((table) => table.actions.includes("delete")).length,
      copyable: tableSnapshots.filter((table) => table.actions.includes("copy")).length,
      automatable: tableSnapshots.filter((table) => table.actions.includes("automate")).length,
      shareable: tableSnapshots.filter((table) => table.actions.includes("share")).length,
      total: tableSnapshots.length
    },
    fields: {
      visible: tableSnapshots.reduce((sum, table) => sum + table.fields.visible, 0),
      editable: tableSnapshots.reduce((sum, table) => sum + (table.fields.editable ?? 0), 0),
      manageable: tableSnapshots.reduce((sum, table) => sum + (table.fields.manageable ?? 0), 0),
      total: tableSnapshots.reduce((sum, table) => sum + table.fields.total, 0)
    },
    records: {
      visible: tableSnapshots.reduce((sum, table) => sum + table.records.visible, 0),
      total: tableSnapshots.reduce((sum, table) => sum + table.records.total, 0)
    }
  }
}

function delta(after: number, before: number) {
  return after - before
}

function tableImpactResult(
  type: "tableAccess" | "tableMember" | "fieldAccess" | "viewAccess",
  before: Awaited<ReturnType<typeof tableSnapshot>>,
  after: Awaited<ReturnType<typeof tableSnapshot>>,
  options: { requiredChanged?: boolean } = {}
) {
  return {
    type,
    before,
    after,
    delta: {
      fields: delta(after.fields.visible, before.fields.visible),
      editableFields: delta(after.fields.editable, before.fields.editable),
      manageableFields: delta(after.fields.manageable, before.fields.manageable),
      views: delta(after.views.visible, before.views.visible),
      records: delta(after.records.visible, before.records.visible),
      actionsAdded: after.actions.filter((action) => !before.actions.includes(action)),
      actionsRemoved: before.actions.filter((action) => !after.actions.includes(action)),
      visibilityChanged: before.visible !== after.visible,
      requiredChanged: options.requiredChanged ?? false
    }
  }
}

function appImpactResult(type: "appAccess" | "appMember", before: AppImpactSnapshot, after: AppImpactSnapshot) {
  return {
    type,
    before,
    after,
    delta: {
      actionsAdded: after.actions.filter((action) => !before.actions.includes(action)),
      actionsRemoved: before.actions.filter((action) => !after.actions.includes(action)),
      visibilityChanged: before.visible !== after.visible,
      dashboardChanged: before.actions.includes("dashboard") !== after.actions.includes("dashboard"),
      copyChanged: before.actions.includes("copy") !== after.actions.includes("copy"),
      manageableChanged: before.actions.includes("manage") !== after.actions.includes("manage")
    }
  }
}

async function appImpactContext(workspaceId: string, targetUserId: string, appId: string) {
  const targetMembership = await prisma.workspaceMember.findUnique({ where: { workspaceId_userId: { workspaceId, userId: targetUserId } } })
  if (!targetMembership) throw badRequest("User is not a workspace member")
  const app = await prisma.businessApp.findFirst({
    where: { id: appId, workspaceId, deletedAt: null },
    select: {
      visibility: true,
      dashboardPolicy: true,
      pageCopyPolicy: true,
      members: { select: { userId: true, role: true } }
    }
  })
  if (!app) throw badRequest("App not found")
  return { targetMembership, app }
}

async function tableImpactContext(workspaceId: string, targetUserId: string, tableId: string) {
  const targetMembership = await prisma.workspaceMember.findUnique({ where: { workspaceId_userId: { workspaceId, userId: targetUserId } } })
  if (!targetMembership) throw badRequest("User is not a workspace member")
  const table = await prisma.dataTable.findFirst({
    where: { id: tableId, deletedAt: null, base: { workspaceId } },
    include: {
      members: true,
      fields: { where: { deletedAt: null }, include: { rolePolicies: true } },
      views: { where: { deletedAt: null } }
    }
  })
  if (!table) throw badRequest("Table not found")
  return { targetMembership, table }
}

function defaultFieldRoleSets(visibility: string) {
  return {
    read: new Set<string>(visibility === "private" ? ["manager"] : ["viewer", "editor", "manager"]),
    update: new Set<string>(visibility === "private" ? ["manager"] : ["editor", "manager"]),
    manage: new Set<string>(["manager"])
  }
}

function fieldRoleSets(field: FieldLike, visibility: string) {
  if (field.rolePolicies.length === 0) return defaultFieldRoleSets(visibility)
  return {
    read: new Set(field.rolePolicies.filter((policy) => policy.canRead).map((policy) => policy.role)),
    update: new Set(field.rolePolicies.filter((policy) => policy.canRead && policy.canUpdate).map((policy) => policy.role)),
    manage: new Set(field.rolePolicies.filter((policy) => policy.canRead && policy.canManage).map((policy) => policy.role))
  }
}

function rolesWithManager(roles: Iterable<string>) {
  const next = new Set(roles)
  next.add("manager")
  return next
}

function fieldWithAccessPatch(field: FieldLike, patch: z.infer<typeof fieldImpactSchema>["fieldAccess"]): FieldLike {
  const visibility = patch.visibility ?? field.visibility
  const isRequired = patch.isRequired ?? field.isRequired
  if (patch.readRoles === undefined && patch.updateRoles === undefined && patch.manageRoles === undefined) return { ...field, visibility, isRequired }
  if (patch.readRoles === null || patch.updateRoles === null || patch.manageRoles === null) return { ...field, visibility, isRequired, rolePolicies: [] }
  const current = fieldRoleSets(field, visibility)
  const readRoles = rolesWithManager(patch.readRoles ?? current.read)
  const updateRoles = rolesWithManager(patch.updateRoles ?? current.update)
  const manageRoles = rolesWithManager(patch.manageRoles ?? current.manage)
  return {
    ...field,
    visibility,
    isRequired,
    rolePolicies: fieldRoles.map((role) => ({
      role,
      canRead: readRoles.has(role),
      canUpdate: updateRoles.has(role) && readRoles.has(role),
      canManage: manageRoles.has(role) && readRoles.has(role)
    }))
  }
}

export async function previewPermissionImpact(requestUserId: string, workspaceId: string, input: z.infer<typeof permissionImpactSchema>) {
  await requirePermission(requestUserId, workspaceId, "manage")
  if (input.type === "memberRemoval") {
    if (!input.member) throw badRequest("member impact input is required")
    return await previewMemberRemovalImpact(workspaceId, input.member.userId)
  }
  if (input.type === "workspaceRoleChange") {
    if (!input.workspaceRole) throw badRequest("workspaceRole impact input is required")
    return await previewWorkspaceRoleChangeImpact(workspaceId, input.workspaceRole.userId, input.workspaceRole.role)
  }
  if (input.type === "appAccess") {
    if (!input.app) throw badRequest("app impact input is required")
    const appInput = input.app
    const { targetMembership, app } = await appImpactContext(workspaceId, appInput.userId, appInput.appId)
    const before = appSnapshot({ workspaceRole: targetMembership.role, userId: appInput.userId, app })
    const after = appSnapshot({
      workspaceRole: targetMembership.role,
      userId: appInput.userId,
      app: {
        ...app,
        visibility: appInput.appAccess.visibility ?? app.visibility,
        dashboardPolicy: appInput.appAccess.dashboardPolicy ?? app.dashboardPolicy,
        pageCopyPolicy: appInput.appAccess.pageCopyPolicy ?? app.pageCopyPolicy
      }
    })
    return appImpactResult("appAccess", before, after)
  }
  if (input.type === "appMember") {
    if (!input.appMember) throw badRequest("app member impact input is required")
    const memberInput = input.appMember
    const { targetMembership, app } = await appImpactContext(workspaceId, memberInput.userId, memberInput.appId)
    const before = appSnapshot({ workspaceRole: targetMembership.role, userId: memberInput.userId, app })
    const members = app.members
      .filter((member) => member.userId !== memberInput.userId)
      .map((member) => ({ userId: member.userId, role: member.role }))
    if (memberInput.role !== "none") members.push({ userId: memberInput.userId, role: memberInput.role })
    const after = appSnapshot({
      workspaceRole: targetMembership.role,
      userId: memberInput.userId,
      app: { ...app, members }
    })
    return appImpactResult("appMember", before, after)
  }
  if (input.type === "tableMember") {
    if (!input.tableMember) throw badRequest("table member impact input is required")
    const memberInput = input.tableMember
    const { targetMembership, table } = await tableImpactContext(workspaceId, memberInput.userId, memberInput.tableId)
    const before = await tableSnapshot({ workspaceRole: targetMembership.role as Role, userId: memberInput.userId, table })
    const members = table.members
      .filter((member) => member.userId !== memberInput.userId)
      .map((member) => ({ userId: member.userId, role: member.role }))
    if (memberInput.role !== "none") members.push({ userId: memberInput.userId, role: memberInput.role })
    const after = await tableSnapshot({
      workspaceRole: targetMembership.role as Role,
      userId: memberInput.userId,
      table: { ...table, members }
    })
    return tableImpactResult("tableMember", before, after)
  }
  if (input.type === "fieldAccess") {
    if (!input.field) throw badRequest("field impact input is required")
    const fieldInput = input.field
    const { targetMembership, table } = await tableImpactContext(workspaceId, fieldInput.userId, fieldInput.tableId)
    const currentField = table.fields.find((field) => field.id === fieldInput.fieldId)
    if (!currentField) throw badRequest("Field not found")
    const nextField = fieldWithAccessPatch(currentField, fieldInput.fieldAccess)
    const before = await tableSnapshot({ workspaceRole: targetMembership.role as Role, userId: fieldInput.userId, table })
    const after = await tableSnapshot({
      workspaceRole: targetMembership.role as Role,
      userId: fieldInput.userId,
      table: {
        ...table,
        fields: table.fields.map((field) => (field.id === fieldInput.fieldId ? nextField : field))
      }
    })
    return tableImpactResult("fieldAccess", before, after, { requiredChanged: currentField.isRequired !== nextField.isRequired })
  }
  if (input.type === "viewAccess") {
    if (!input.view) throw badRequest("view impact input is required")
    const viewInput = input.view
    const { targetMembership, table } = await tableImpactContext(workspaceId, viewInput.userId, viewInput.tableId)
    if (!table.views.some((view) => "id" in view && view.id === viewInput.viewId)) throw badRequest("View not found")
    const before = await tableSnapshot({ workspaceRole: targetMembership.role as Role, userId: viewInput.userId, table })
    const after = await tableSnapshot({
      workspaceRole: targetMembership.role as Role,
      userId: viewInput.userId,
      table: {
        ...table,
        views: table.views.map((view) => ("id" in view && view.id === viewInput.viewId ? { ...view, visibility: viewInput.visibility } : view))
      }
    })
    return tableImpactResult("viewAccess", before, after)
  }
  if (input.type !== "tableAccess" || !input.table) throw badRequest("Unsupported impact preview type")
  const { targetMembership, table } = await tableImpactContext(workspaceId, input.table.userId, input.table.tableId)

  const before = await tableSnapshot({ workspaceRole: targetMembership.role as Role, userId: input.table.userId, table })
  const patch = input.table.tableAccess
  const afterTable: TableLike = {
    ...table,
    visibility: patch.visibility ?? table.visibility,
    recordScope: patch.recordScope ?? table.recordScope,
    recordOwnerFieldId: patch.recordOwnerFieldId === undefined ? table.recordOwnerFieldId : patch.recordOwnerFieldId,
    recordRule: patch.recordScope === "filter" ? ((patch.recordRule ?? table.recordRule) as Prisma.JsonValue) : patch.recordRule === null ? {} : table.recordRule,
    recordRoleRules: patch.recordRoleRules === undefined ? table.recordRoleRules : (normalizeRecordRoleRulesForStorage(patch.recordRoleRules) as Prisma.JsonValue),
    importPolicy: patch.importPolicy ?? table.importPolicy,
    exportPolicy: patch.exportPolicy ?? table.exportPolicy,
    downloadPolicy: patch.downloadPolicy ?? table.downloadPolicy,
    deletePolicy: patch.deletePolicy ?? table.deletePolicy,
    copyPolicy: patch.copyPolicy ?? table.copyPolicy,
    automationPolicy: patch.automationPolicy ?? table.automationPolicy,
    sharePolicy: patch.sharePolicy ?? table.sharePolicy
  }
  const after = await tableSnapshot({ workspaceRole: targetMembership.role as Role, userId: input.table.userId, table: afterTable })

  return tableImpactResult("tableAccess", before, after)
}

async function previewWorkspaceRoleChangeImpact(workspaceId: string, targetUserId: string, nextRole: "admin" | "editor" | "viewer") {
  const targetMembership = await prisma.workspaceMember.findUnique({
    where: { workspaceId_userId: { workspaceId, userId: targetUserId } },
    include: { user: { select: { id: true, email: true, name: true, avatarUrl: true } } }
  })
  if (!targetMembership) throw badRequest("User is not a workspace member")
  if (targetMembership.role === "owner") throw badRequest("Workspace owner role cannot be changed")
  if (targetMembership.role === nextRole) throw badRequest("Workspace role is unchanged")
  const workspace = await prisma.workspace.findFirst({
    where: { id: workspaceId, deletedAt: null },
    select: {
      apps: {
        where: { deletedAt: null },
        orderBy: { sortOrder: "asc" },
        select: {
          visibility: true,
          dashboardPolicy: true,
          pageCopyPolicy: true,
          members: { select: { userId: true, role: true } }
        }
      },
      bases: {
        where: { deletedAt: null },
        orderBy: { sortOrder: "asc" },
        select: {
          tables: {
            where: { deletedAt: null },
            orderBy: { sortOrder: "asc" },
            include: {
              members: true,
              fields: { where: { deletedAt: null }, include: { rolePolicies: true } },
              views: { where: { deletedAt: null } }
            }
          }
        }
      }
    }
  })
  if (!workspace) throw badRequest("Workspace not found")
  const tables = workspace.bases.flatMap((base) => base.tables)
  const before = await workspaceRoleSnapshot({ workspaceRole: targetMembership.role, userId: targetUserId, apps: workspace.apps, tables })
  const after = await workspaceRoleSnapshot({ workspaceRole: nextRole, userId: targetUserId, apps: workspace.apps, tables })
  return {
    type: "workspaceRoleChange",
    user: targetMembership.user,
    before,
    after,
    delta: {
      workspaceActionsAdded: after.workspaceActions.filter((action) => !before.workspaceActions.includes(action)),
      workspaceActionsRemoved: before.workspaceActions.filter((action) => !after.workspaceActions.includes(action)),
      appsVisible: delta(after.apps.visible, before.apps.visible),
      appsManageable: delta(after.apps.manageable, before.apps.manageable),
      appPagesCopyable: delta(after.apps.copyable, before.apps.copyable),
      dashboards: delta(after.apps.dashboard, before.apps.dashboard),
      tablesVisible: delta(after.tables.visible, before.tables.visible),
      tablesManageable: delta(after.tables.manageable, before.tables.manageable),
      tablesImportable: delta(after.tables.importable, before.tables.importable),
      tablesExportable: delta(after.tables.exportable, before.tables.exportable),
      tablesDownloadable: delta(after.tables.downloadable, before.tables.downloadable),
      tablesDeletable: delta(after.tables.deletable, before.tables.deletable),
      tablesCopyable: delta(after.tables.copyable, before.tables.copyable),
      tablesAutomatable: delta(after.tables.automatable, before.tables.automatable),
      tablesShareable: delta(after.tables.shareable, before.tables.shareable),
      fieldsVisible: delta(after.fields.visible, before.fields.visible),
      fieldsEditable: delta(after.fields.editable, before.fields.editable),
      fieldsManageable: delta(after.fields.manageable, before.fields.manageable),
      recordsVisible: delta(after.records.visible, before.records.visible)
    }
  }
}

async function previewMemberRemovalImpact(workspaceId: string, targetUserId: string) {
  const membership = await prisma.workspaceMember.findUnique({
    where: { workspaceId_userId: { workspaceId, userId: targetUserId } },
    include: { user: { select: { id: true, email: true, name: true, avatarUrl: true } } }
  })
  if (!membership) throw badRequest("User is not a workspace member")
  if (membership.role === "owner") throw badRequest("Workspace owner cannot be removed")

  const [appMembers, tableMembers] = await Promise.all([
    prisma.appMember.findMany({
      where: { userId: targetUserId, app: { workspaceId, deletedAt: null } },
      select: { appId: true, role: true, app: { select: { id: true, name: true, icon: true } } },
      orderBy: { createdAt: "asc" }
    }),
    prisma.tableMember.findMany({
      where: { userId: targetUserId, table: { deletedAt: null, base: { workspaceId } } },
      select: { tableId: true, role: true, table: { select: { id: true, name: true, icon: true, base: { select: { name: true } } } } },
      orderBy: { createdAt: "asc" }
    })
  ])

  return {
    type: "memberRemoval",
    user: membership.user,
    before: {
      workspaceRole: membership.role,
      workspaceMember: true,
      appMembers: appMembers.map((member) => ({
        appId: member.appId,
        appName: member.app.name,
        appIcon: member.app.icon,
        role: member.role
      })),
      tableMembers: tableMembers.map((member) => ({
        tableId: member.tableId,
        tableName: member.table.name,
        tableIcon: member.table.icon,
        baseName: member.table.base.name,
        role: member.role
      }))
    },
    after: {
      workspaceMember: false,
      appMembers: [],
      tableMembers: []
    },
    delta: {
      workspaceMemberRemoved: true,
      appMembersRemoved: appMembers.length,
      tableMembersRemoved: tableMembers.length
    },
    rollback: {
      supported: true,
      note: "新产生的成员移除审计会保留并可恢复这些 App/Table 细分授权。"
    }
  }
}
