import { badRequest } from "@/server/common/errors"
import { prisma } from "@/server/db/prisma"
import { can, requirePermission, type Action, type Role } from "@/server/permissions/policy"
import { fieldDependenciesForDelete } from "@/server/modules/fields/field-dependencies"
import { manageableFieldsForUser, visibleFieldsForUser, writableFieldsForUser } from "@/server/modules/fields/field-visibility"
import { permissionActivityActions } from "@/server/modules/permissions/permission-audit"
import { flattenRecordFilterConditions, recordFilterRuleSchema, recordFilterRuleStats } from "@/server/modules/records/record-filter-rule"
import { normalizeRecordRoleRules, recordRuleForRole, type RecordRuleRole } from "@/server/modules/records/record-role-rules"
import { recordWhereForUser } from "@/server/modules/records/record-permissions"
import { effectiveTableActions } from "@/server/modules/tables/table-permissions"

const allActions: Action[] = ["read", "create", "update", "delete", "manage", "import", "export", "download", "copy", "automate", "share"]

function workspaceRoleName(role: string) {
  if (role === "owner") return "所有者"
  if (role === "admin") return "管理员"
  if (role === "editor") return "编辑者"
  if (role === "viewer") return "查看者"
  return role
}

function memberRoleName(role: string) {
  if (role === "manager") return "管理者"
  if (role === "editor") return "编辑者"
  if (role === "viewer") return "查看者"
  return role
}

function workspaceActions(role: string) {
  if (!["owner", "admin", "editor", "viewer"].includes(role)) return []
  return allActions.filter((action) => can(role as Role, action))
}

function canManageWorkspaceRole(role: string) {
  return ["owner", "admin", "editor", "viewer"].includes(role) && can(role as Role, "manage")
}

function appActions(input: { workspaceRole: string; appVisibility: string; appRole?: string | null; dashboardPolicy?: string | null; pageCopyPolicy?: string | null }) {
  const actions = new Set<"read" | "manage" | "copy" | "dashboard">()
  const managesApp = input.workspaceRole === "owner" || input.workspaceRole === "admin" || input.appRole === "manager"
  if (input.workspaceRole === "owner" || input.workspaceRole === "admin") {
    actions.add("read")
    actions.add("manage")
  } else if (input.appVisibility !== "private") {
    actions.add("read")
  }
  if (input.appRole === "manager") {
    actions.add("read")
    actions.add("manage")
  } else if (input.appRole === "editor" || input.appRole === "viewer") {
    actions.add("read")
  }
  if (actions.has("read")) actions.add("dashboard")
  const dashboardPolicy = input.dashboardPolicy ?? "members"
  if (dashboardPolicy === "disabled" || (dashboardPolicy === "managers" && !actions.has("manage"))) actions.delete("dashboard")
  const pageCopyPolicy = input.pageCopyPolicy ?? "managers"
  if (pageCopyPolicy !== "disabled" && managesApp) actions.add("copy")
  return [...actions]
}

function appSources(input: { workspaceRole: string; appVisibility: string; appRole?: string | null }) {
  const sources: string[] = []
  if (input.workspaceRole === "owner" || input.workspaceRole === "admin") sources.push(`工作区${workspaceRoleName(input.workspaceRole)}`)
  if (input.appVisibility !== "private") sources.push("应用对工作区成员可见")
  if (input.appRole) sources.push(`应用成员角色：${memberRoleName(input.appRole)}`)
  return sources
}

function tableSources(input: { workspaceRole: string; tableVisibility: string; tableRole?: string | null }) {
  const sources: string[] = []
  if (input.workspaceRole === "owner" || input.workspaceRole === "admin") sources.push(`工作区${workspaceRoleName(input.workspaceRole)}`)
  if (input.tableVisibility !== "private") sources.push("表对工作区成员可见")
  if (input.tableRole) sources.push(`表成员角色：${memberRoleName(input.tableRole)}`)
  return sources
}

function recordRuleRoleFromActions(actions: Action[]): RecordRuleRole | null {
  if (actions.includes("manage")) return "manager"
  if (actions.includes("update") || actions.includes("create")) return "editor"
  if (actions.includes("read")) return "viewer"
  return null
}

function recordScopeLabel(table: { recordScope: string; recordOwnerFieldId?: string | null; recordRule?: unknown }, fields: Array<{ id: string; name: string }>) {
  if (table.recordScope === "creator") return "仅创建人可见"
  if (table.recordScope === "ownerField") {
    const ownerField = fields.find((field) => field.id === table.recordOwnerFieldId)
    return `按用户字段分配${ownerField ? `：${ownerField.name}` : ""}`
  }
  if (table.recordScope === "filter") {
    const parsed = recordFilterRuleSchema.safeParse(table.recordRule)
    const rule = parsed.success ? parsed.data : null
    const conditions = rule ? flattenRecordFilterConditions(rule) : []
    if (rule && recordFilterRuleStats(rule).groups > 1) return `按嵌套条件规则：${conditions.length} 个条件 · 顶层${rule.operator === "or" ? "任一满足" : "全部满足"}`
    if (conditions.length > 1) return `按条件规则：${conditions.length} 个条件 · ${rule?.operator === "or" ? "任一满足" : "全部满足"}`
    const condition = conditions[0]
    const field = fields.find((item) => item.id === condition?.fieldId)
    return condition ? `按条件规则：${field?.name ?? condition.fieldId} ${condition.operator}` : "按条件规则"
  }
  return "全部记录"
}

function recordRoleRuleLabels(table: { recordScope: string; recordOwnerFieldId: string | null; recordRule?: unknown; recordRoleRules?: unknown }, fields: Array<{ id: string; name: string }>) {
  const rules = normalizeRecordRoleRules(table.recordRoleRules)
  return Object.fromEntries(
    Object.entries(rules).map(([role, rule]) => [role, recordScopeLabel({ recordScope: rule.recordScope, recordOwnerFieldId: rule.recordOwnerFieldId ?? null, recordRule: rule.recordRule }, fields)])
  )
}

function fieldReadRoles(field: { visibility: string; rolePolicies?: Array<{ role: string; canRead: boolean; canUpdate?: boolean; canManage?: boolean }> }) {
  if (field.rolePolicies && field.rolePolicies.length > 0) return field.rolePolicies.filter((policy) => policy.canRead).map((policy) => policy.role)
  if (field.visibility === "private") return ["manager"]
  return ["viewer", "editor", "manager"]
}

function fieldUpdateRoles(field: { visibility: string; rolePolicies?: Array<{ role: string; canRead: boolean; canUpdate?: boolean; canManage?: boolean }> }) {
  if (field.rolePolicies && field.rolePolicies.length > 0) return field.rolePolicies.filter((policy) => policy.canRead && policy.canUpdate).map((policy) => policy.role)
  if (field.visibility === "private") return ["manager"]
  return ["editor", "manager"]
}

function fieldManageRoles(field: { rolePolicies?: Array<{ role: string; canRead: boolean; canUpdate?: boolean; canManage?: boolean }> }) {
  if (field.rolePolicies && field.rolePolicies.length > 0) return field.rolePolicies.filter((policy) => policy.canRead && policy.canManage).map((policy) => policy.role)
  return ["manager"]
}

function fieldPolicyMode(field: { rolePolicies?: Array<{ role: string; canRead: boolean; canUpdate?: boolean; canManage?: boolean }> }) {
  return field.rolePolicies && field.rolePolicies.length > 0 ? "role" : "legacy"
}

function fieldOptionConfig(field: { type: string; config: unknown }) {
  if (field.type !== "singleSelect" && field.type !== "multiSelect") return {}
  if (!field.config || typeof field.config !== "object" || Array.isArray(field.config)) return { options: [] }
  const options = (field.config as { options?: unknown }).options
  return {
    options: Array.isArray(options)
      ? options
          .map((option) => {
            if (!option || typeof option !== "object" || Array.isArray(option)) return null
            const item = option as { id?: unknown; label?: unknown; color?: unknown }
            if (typeof item.id !== "string" || typeof item.label !== "string") return null
            return { id: item.id, label: item.label, color: typeof item.color === "string" ? item.color : "gray" }
          })
          .filter((option) => option !== null)
      : []
  }
}

function hiddenFieldReason(field: { visibility: string; type: string; rolePolicies?: Array<{ role: string; canRead: boolean; canUpdate?: boolean; canManage?: boolean }> }) {
  if (fieldPolicyMode(field) === "role") return "该成员表角色未被允许查看此字段"
  if (field.visibility === "private") return "字段仅表管理者可见"
  if (field.type === "lookup" || field.type === "rollup" || field.type === "formula") return "派生字段引用了不可见字段"
  return "字段权限规则限制"
}

const highRiskFieldConfigTypes = new Set(["linkRecord", "lookup", "rollup", "formula"])

type FieldStructureBoundaryInput = Parameters<typeof fieldDependenciesForDelete>[0] & { isPrimary: boolean }

function fieldStructureBoundary(field: FieldStructureBoundaryInput, baseFields: Parameters<typeof fieldDependenciesForDelete>[1]) {
  const dependencies = fieldDependenciesForDelete(field, baseFields)
  const deleteState = field.isPrimary || dependencies.length > 0 ? "blocked" : "managerOnly"
  const deleteReason = field.isPrimary
    ? "主字段不可删除"
    : dependencies.length > 0
      ? `被 ${dependencies.length} 个字段依赖`
      : "仅表管理者可删除"
  return {
    deleteState,
    deleteReason,
    dependencyCount: dependencies.length,
    typeConfigReason: highRiskFieldConfigTypes.has(field.type) ? "类型与高风险配置仅表管理者可改" : "字段类型仅表管理者可改"
  }
}

export async function getWorkspacePermissionOverview(requestUserId: string, workspaceId: string, targetUserId?: string | null) {
  await requirePermission(requestUserId, workspaceId, "manage")
  const now = new Date()
  const workspace = await prisma.workspace.findFirst({
    where: { id: workspaceId, deletedAt: null },
    select: {
      id: true,
      name: true,
      ownerId: true,
      members: {
        orderBy: { createdAt: "asc" },
        include: { user: { select: { id: true, email: true, name: true, avatarUrl: true } } }
      },
      invitations: {
        where: {
          status: "pending",
          OR: [{ expiresAt: null }, { expiresAt: { gt: now } }]
        },
        include: { invitedBy: { select: { id: true, email: true, name: true, avatarUrl: true } } },
        orderBy: { createdAt: "desc" }
      },
      apps: {
        where: { deletedAt: null },
        orderBy: { sortOrder: "asc" },
        include: {
          members: true,
          base: { select: { id: true, name: true } }
        }
      },
      bases: {
        where: { deletedAt: null },
        orderBy: { sortOrder: "asc" },
        include: {
          tables: {
            where: { deletedAt: null },
            orderBy: { sortOrder: "asc" },
            include: {
              members: true,
              fields: {
                where: { deletedAt: null },
                orderBy: { sortOrder: "asc" },
                include: { rolePolicies: { orderBy: { role: "asc" } } }
              },
              views: { where: { deletedAt: null }, orderBy: { sortOrder: "asc" } }
            }
          }
        }
      }
    }
  })
  if (!workspace) throw badRequest("Workspace not found")

  const selectedUserId = targetUserId ?? requestUserId
  const targetMembership = workspace.members.find((member) => member.userId === selectedUserId)
  if (!targetMembership) throw badRequest("User is not a workspace member")

  const tablePreviews = await Promise.all(
    workspace.bases.flatMap((base) =>
      base.tables.map(async (table) => {
        const baseFields = base.tables.flatMap((item) => item.fields)
        const tableRole = table.members.find((member) => member.userId === selectedUserId)?.role ?? null
        const actions = effectiveTableActions({
          workspaceRole: targetMembership.role,
          tableVisibility: table.visibility,
          tableRole,
          importPolicy: table.importPolicy,
          exportPolicy: table.exportPolicy,
          downloadPolicy: table.downloadPolicy,
          deletePolicy: table.deletePolicy,
          copyPolicy: table.copyPolicy,
          automationPolicy: table.automationPolicy,
          sharePolicy: table.sharePolicy
        })
        const recordRuleRole = recordRuleRoleFromActions(actions)
        const effectiveRecordRule = recordRuleForRole(table, recordRuleRole)
        const visible = actions.includes("read")
        const [totalRecords, visibleRecords, visibleFields, writableFields, manageableFields] = await Promise.all([
          prisma.dataRecord.count({ where: { tableId: table.id, deletedAt: null } }),
          visible
            ? recordWhereForUser(selectedUserId, table.id, "read")
                .then((where) => prisma.dataRecord.count({ where }))
                .catch(() => 0)
            : Promise.resolve(0),
          visible ? visibleFieldsForUser(selectedUserId, table.id, table.fields).catch(() => []) : Promise.resolve([]),
          actions.includes("update") ? writableFieldsForUser(selectedUserId, table.id, table.fields).catch(() => []) : Promise.resolve([]),
          visible ? manageableFieldsForUser(selectedUserId, table.id, table.fields).catch(() => []) : Promise.resolve([])
        ])
        const visibleFieldIds = new Set(visibleFields.map((field) => field.id))
        const writableFieldIds = new Set(writableFields.map((field) => field.id))
        const manageableFieldIds = new Set(manageableFields.map((field) => field.id))
        const hiddenFields = table.fields
          .filter((field) => !visibleFieldIds.has(field.id))
          .map((field) => ({ id: field.id, name: field.name, type: field.type, reason: hiddenFieldReason(field) }))
        const visibleViews = visible ? table.views.filter((view) => view.visibility !== "private" || actions.includes("manage")) : []
        const firstView = visibleViews[0]

        return {
          id: table.id,
          name: table.name,
          icon: table.icon,
          baseId: base.id,
          baseName: base.name,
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
          sharePolicy: table.sharePolicy,
          recordRuleLabel: recordScopeLabel(effectiveRecordRule, table.fields),
          baseRecordRuleLabel: recordScopeLabel(table, table.fields),
          recordRoleRuleLabels: recordRoleRuleLabels(table, table.fields),
          tableRole,
          actions,
          sources: tableSources({ workspaceRole: targetMembership.role, tableVisibility: table.visibility, tableRole }),
          visible,
          fields: {
            total: table.fields.length,
            visible: visibleFields.length,
            editable: writableFields.length,
            manageable: manageableFields.length,
            items: table.fields.map((field) => ({
              id: field.id,
              name: field.name,
              type: field.type,
              config: fieldOptionConfig(field),
              visibility: field.visibility,
              sortOrder: field.sortOrder,
              policyMode: fieldPolicyMode(field),
              readRoles: fieldReadRoles(field),
              updateRoles: fieldUpdateRoles(field),
              manageRoles: fieldManageRoles(field),
              isPrimary: field.isPrimary,
              isRequired: field.isRequired,
              visible: visibleFieldIds.has(field.id),
              editable: writableFieldIds.has(field.id),
              manageable: manageableFieldIds.has(field.id),
              structure: fieldStructureBoundary(field, baseFields),
              reason: visibleFieldIds.has(field.id) ? null : hiddenFieldReason(field)
            })),
            userOptions: table.fields
              .filter((field) => field.type === "user")
              .map((field) => ({ id: field.id, name: field.name })),
            hidden: hiddenFields
          },
          views: {
            total: table.views.length,
            visible: visibleViews.length,
            items: table.views.map((view) => ({
              id: view.id,
              name: view.name,
              type: view.type,
              visibility: view.visibility,
              visible: visibleViews.some((item) => item.id === view.id),
              reason: view.visibility === "private" && !actions.includes("manage") ? "视图仅表管理者可见" : null
            }))
          },
          records: {
            total: totalRecords,
            visible: visibleRecords
          },
          firstViewId: firstView?.id ?? null,
          firstViewType: firstView?.type ?? null
        }
      })
    )
  )

  const appPreviews = workspace.apps.map((app) => {
    const appRole = app.members.find((member) => member.userId === selectedUserId)?.role ?? null
    const actions = appActions({ workspaceRole: targetMembership.role, appVisibility: app.visibility, appRole, dashboardPolicy: app.dashboardPolicy, pageCopyPolicy: app.pageCopyPolicy })
    return {
      id: app.id,
      name: app.name,
      icon: app.icon,
      color: app.color,
      visibility: app.visibility,
      dashboardPolicy: app.dashboardPolicy,
      pageCopyPolicy: app.pageCopyPolicy,
      baseId: app.baseId,
      baseName: app.base?.name ?? null,
      appRole,
      actions,
      visible: actions.includes("read"),
      sources: appSources({ workspaceRole: targetMembership.role, appVisibility: app.visibility, appRole })
    }
  })

  const visibleTables = tablePreviews.filter((table) => table.visible)
  const visibleApps = appPreviews.filter((app) => app.visible)
  const memberGrantSummaries = new Map(
    workspace.members.map((member) => [
      member.userId,
      {
        appGrants: 0,
        tableGrants: 0,
        privateAppGrants: 0,
        privateTableGrants: 0,
        appManagerGrants: 0,
        tableManagerGrants: 0
      }
    ])
  )
  for (const app of workspace.apps) {
    for (const member of app.members) {
      const summary = memberGrantSummaries.get(member.userId)
      if (!summary) continue
      summary.appGrants += 1
      if (app.visibility === "private") summary.privateAppGrants += 1
      if (member.role === "manager") summary.appManagerGrants += 1
    }
  }
  for (const base of workspace.bases) {
    for (const table of base.tables) {
      for (const member of table.members) {
        const summary = memberGrantSummaries.get(member.userId)
        if (!summary) continue
        summary.tableGrants += 1
        if (table.visibility === "private") summary.privateTableGrants += 1
        if (member.role === "manager") summary.tableManagerGrants += 1
      }
    }
  }
  const auditActivities = await prisma.permissionAuditLog.findMany({
    where: {
      workspaceId,
      action: { in: [...permissionActivityActions] }
    },
    include: {
      actor: { select: { id: true, email: true, name: true, avatarUrl: true } },
      table: { select: { id: true, name: true, icon: true } }
    },
    orderBy: { createdAt: "desc" },
    take: 30
  })

  return {
    workspace: {
      id: workspace.id,
      name: workspace.name,
      ownerId: workspace.ownerId
    },
    members: workspace.members.map((member) => ({
      id: member.id,
      userId: member.userId,
      role: member.role,
      user: member.user,
      accessSummary: memberGrantSummaries.get(member.userId) ?? {
        appGrants: 0,
        tableGrants: 0,
        privateAppGrants: 0,
        privateTableGrants: 0,
        appManagerGrants: 0,
        tableManagerGrants: 0
      }
    })),
    invitations: workspace.invitations.map((invitation) => ({
      id: invitation.id,
      workspaceId: invitation.workspaceId,
      email: invitation.email,
      role: invitation.role,
      status: invitation.status,
      expiresAt: invitation.expiresAt,
      createdAt: invitation.createdAt,
      invitedBy: invitation.invitedBy
    })),
    preview: {
      user: targetMembership.user,
      workspaceRole: targetMembership.role,
      workspaceActions: workspaceActions(targetMembership.role),
      canManageWorkspace: canManageWorkspaceRole(targetMembership.role),
      summary: {
        apps: { visible: visibleApps.length, total: appPreviews.length },
        tables: { visible: visibleTables.length, total: tablePreviews.length },
        fields: {
          visible: tablePreviews.reduce((sum, table) => sum + table.fields.visible, 0),
          editable: tablePreviews.reduce((sum, table) => sum + table.fields.editable, 0),
          manageable: tablePreviews.reduce((sum, table) => sum + table.fields.manageable, 0),
          total: tablePreviews.reduce((sum, table) => sum + table.fields.total, 0)
        },
        records: {
          visible: tablePreviews.reduce((sum, table) => sum + table.records.visible, 0),
          total: tablePreviews.reduce((sum, table) => sum + table.records.total, 0)
        }
      },
      apps: appPreviews,
      tables: tablePreviews
    },
    audit: auditActivities
  }
}
