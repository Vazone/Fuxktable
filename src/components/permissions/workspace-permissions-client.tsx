"use client"

import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import { Activity, AlertTriangle, ArrowLeft, CheckCircle2, ChevronLeft, ChevronRight, Clock, Columns3, Eye, FileDown, Gauge, KeyRound, LockKeyhole, MailPlus, Search, Shield, Sparkles, Table2, Trash2, Undo2, Users, X } from "lucide-react"
import { useEffect, useMemo, useState, type FormEvent } from "react"
import { auditFiltersFromParams, clearAuditFilterValue, emptyAuditFilters, hasAuditFilters, writeAuditFiltersToParams, type AuditFilterKey, type AuditFilters } from "@/components/permissions/audit-filter-url"
import { auditResourceTarget } from "@/components/permissions/audit-resource-target"
import {
  buildSelectFieldOptions,
  fieldOptionsToText,
  fieldSupportsOptionManagement,
  removedSelectFieldOptions,
  type PermissionSelectOption
} from "@/components/permissions/permission-field-options"
import { workspaceOwnerIntegrity } from "@/components/permissions/permission-governance"
import { paginatePermissionItems } from "@/components/permissions/permission-pagination"
import {
  applyAuditResourceTargetParams,
  applyPermissionSectionParams,
  applyResourcePaneParams,
  clearPermissionResourceFocus,
  permissionSectionFromValue,
  resourcePermissionPaneFromValue,
  type PermissionSection,
  type ResourcePermissionPane
} from "@/components/permissions/permission-url-state"
import { typeLabels } from "@/components/grid/grid-field-utils"
import { AppShell } from "@/components/shell/app-shell"
import { Button } from "@/components/ui/button"
import { Input, Select, Textarea } from "@/components/ui/input"
import { apiFetch, formatError } from "@/lib/api"
import { memberRoleLabel, workspaceRoleLabel } from "@/lib/role-labels"
import type { User } from "@/lib/types"

type PermissionAction = "read" | "create" | "update" | "delete" | "manage" | "import" | "export" | "download" | "copy" | "automate" | "share"
type AppPermissionAction = "read" | "manage" | "copy" | "dashboard"
type RecordFilterCondition = { fieldId: string; operator: string; value?: unknown }
type RecordFilterNode = RecordFilterCondition | RecordFilterRule
type RecordFilterRule = {
  operator?: "and" | "or"
  conditions?: RecordFilterNode[]
}
type RecordRoleRule = {
  recordScope: string
  recordOwnerFieldId?: string | null
  recordRule?: RecordFilterRule | null
}

interface PermissionOverview {
  workspace: { id: string; name: string; ownerId: string }
  members: Array<{
    id: string
    userId: string
    role: string
    user: User
    accessSummary?: {
      appGrants: number
      tableGrants: number
      privateAppGrants: number
      privateTableGrants: number
      appManagerGrants: number
      tableManagerGrants: number
    }
  }>
  invitations: Array<{ id: string; workspaceId: string; email: string; role: string; status: string; expiresAt?: string | null; createdAt: string; invitedBy?: User }>
  preview: {
    user: User
    workspaceRole: string
    workspaceActions: PermissionAction[]
    canManageWorkspace: boolean
    summary: {
      apps: { visible: number; total: number }
      tables: { visible: number; total: number }
      fields: { visible: number; editable?: number; manageable?: number; total: number }
      records: { visible: number; total: number }
    }
    apps: Array<{
      id: string
      name: string
      icon?: string | null
      color?: string | null
      visibility: string
      dashboardPolicy: string
      pageCopyPolicy: string
      baseName?: string | null
      appRole?: string | null
      actions: AppPermissionAction[]
      visible: boolean
      sources: string[]
    }>
    tables: Array<{
      id: string
      name: string
      icon?: string | null
      baseName: string
      visibility: string
      recordScope: string
      recordOwnerFieldId?: string | null
      recordRule?: RecordFilterRule
      recordRoleRules?: Record<string, RecordRoleRule | null>
      importPolicy: string
      exportPolicy: string
      downloadPolicy: string
      deletePolicy: string
      copyPolicy: string
      automationPolicy: string
      sharePolicy: string
      recordRuleLabel: string
      baseRecordRuleLabel?: string
      recordRoleRuleLabels?: Record<string, string>
      tableRole?: string | null
      actions: PermissionAction[]
      sources: string[]
      visible: boolean
      fields: {
        total: number
        visible: number
        editable?: number
        manageable?: number
        items: Array<{
          id: string
          name: string
          type: string
          config?: {
            options?: PermissionSelectOption[]
          }
          visibility: string
          sortOrder: number
          policyMode: "legacy" | "role" | string
          readRoles: string[]
          updateRoles: string[]
          manageRoles: string[]
          isPrimary: boolean
          isRequired: boolean
          visible: boolean
          editable?: boolean
          manageable?: boolean
          structure: {
            deleteState: "blocked" | "managerOnly" | string
            deleteReason: string
            dependencyCount: number
            typeConfigReason: string
          }
          reason?: string | null
        }>
        userOptions: Array<{ id: string; name: string }>
        hidden: Array<{ id: string; name: string; type: string; reason: string }>
      }
      views: {
        total: number
        visible: number
        items: Array<{ id: string; name: string; type: string; visibility: string; visible: boolean; reason?: string | null }>
      }
      records: { total: number; visible: number }
      firstViewId?: string | null
      firstViewType?: string | null
    }>
  }
  audit: Array<{
    id: string
    workspaceId: string
    tableId?: string | null
    recordId?: string | null
    action: string
    resourceType?: string
    resourceId?: string | null
    payload: Record<string, unknown>
    before?: unknown
    after?: unknown
    createdAt: string
    actor: User
    table?: { id: string; name: string; icon?: string | null } | null
  }>
}

type PermissionPreviewTable = PermissionOverview["preview"]["tables"][number]
type PermissionPreviewField = PermissionPreviewTable["fields"]["items"][number]
type PermissionAuditItem = PermissionOverview["audit"][number]
type GovernanceRiskLevel = "high" | "medium" | "low"
type GovernanceRisk = { id: string; level: GovernanceRiskLevel; title: string; detail: string; section: PermissionSection; actionLabel: string; resourcePane?: ResourcePermissionPane }

interface MemberRemovalImpact {
  type: "memberRemoval"
  before: {
    workspaceRole: string
    appMembers: Array<{ appId: string; appName: string; role: string }>
    tableMembers: Array<{ tableId: string; tableName: string; baseName: string; role: string }>
  }
  delta: { appMembersRemoved: number; tableMembersRemoved: number }
  rollback?: { supported: boolean; note?: string }
}

interface PermissionAuditResponse {
  items: PermissionAuditItem[]
  actions: Array<{ value: string; label: string }>
  resourceTypes: Array<{ value: string; label: string }>
}

interface PermissionAuditRetention {
  retentionDays: number
  minRetentionDays: number
  maxRetentionDays: number
  cutoff: string
  totalCount: number
  expiredCount: number
  retainedCount: number
  oldestCreatedAt: string | null
  newestCreatedAt: string | null
}

interface TablePermissionImpact {
  type: "tableAccess" | "tableMember" | "fieldAccess" | "viewAccess"
  before: { visible: boolean; actions: string[]; fields: { visible: number; editable?: number; manageable?: number; total: number }; views: { visible: number; total: number }; records: { visible: number; total: number } }
  after: { visible: boolean; actions: string[]; fields: { visible: number; editable?: number; manageable?: number; total: number }; views: { visible: number; total: number }; records: { visible: number; total: number } }
  delta: { fields: number; editableFields?: number; manageableFields?: number; views: number; records: number; actionsAdded: string[]; actionsRemoved: string[]; visibilityChanged: boolean; requiredChanged?: boolean }
}

interface AppPermissionImpact {
  type: "appAccess" | "appMember"
  before: { visible: boolean; actions: string[] }
  after: { visible: boolean; actions: string[] }
  delta: { actionsAdded: string[]; actionsRemoved: string[]; visibilityChanged: boolean; dashboardChanged: boolean; copyChanged: boolean; manageableChanged: boolean }
}

type PermissionImpact = TablePermissionImpact | AppPermissionImpact

type WorkspaceRoleImpactSnapshot = {
  workspaceRole: string
  workspaceActions: PermissionAction[]
  apps: { visible: number; manageable: number; copyable: number; dashboard: number; total: number }
  tables: { visible: number; manageable: number; importable: number; exportable: number; downloadable: number; deletable: number; copyable: number; automatable: number; shareable: number; total: number }
  fields: { visible: number; editable: number; manageable: number; total: number }
  records: { visible: number; total: number }
}

interface WorkspaceRoleImpact {
  type: "workspaceRoleChange"
  before: WorkspaceRoleImpactSnapshot
  after: WorkspaceRoleImpactSnapshot
  delta: {
    workspaceActionsAdded: PermissionAction[]
    workspaceActionsRemoved: PermissionAction[]
    appsVisible: number
    appsManageable: number
    appPagesCopyable: number
    dashboards: number
    tablesVisible: number
    tablesManageable: number
    tablesImportable: number
    tablesExportable: number
    tablesDownloadable: number
    tablesDeletable: number
    tablesCopyable: number
    tablesAutomatable: number
    tablesShareable: number
    fieldsVisible: number
    fieldsEditable: number
    fieldsManageable: number
    recordsVisible: number
  }
}

type PermissionTemplateId = "workspaceViewer" | "workspaceEditor" | "workspaceAdmin" | "appViewer" | "appManager" | "tableViewer" | "tableEditor" | "tableManager"
type PermissionTemplateScope = "workspace" | "app" | "table"
type PermissionTemplateRoleChange = { id: string; name: string; beforeRole: string | null; afterRole: string | null }
interface PermissionTemplatePlan {
  template: { id: PermissionTemplateId; name: string; description: string; scope: PermissionTemplateScope }
  target: { appId?: string | null; appName?: string | null; tableId?: string | null; tableName?: string | null; label?: string | null }
  member: { userId: string; email: string; name?: string | null; beforeWorkspaceRole: string; afterWorkspaceRole: string }
  changes: {
    workspaceRoleChanged: boolean
    appRoles: PermissionTemplateRoleChange[]
    tableRoles: PermissionTemplateRoleChange[]
  }
  summary: { appRolesChanged: number; tableRolesChanged: number; explicitRolesRemoved: number }
  warnings: string[]
}

const actionLabels: Record<string, string> = {
  read: "查看",
  create: "新增",
  update: "编辑",
  delete: "删除",
  manage: "管理",
  import: "导入",
  export: "导出",
  download: "下载附件",
  copy: "复制",
  automate: "管理自动化",
  share: "分享",
  dashboard: "仪表盘"
}
const permissionAuditActionOptions = [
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
].map((value) => ({ value, label: auditActionLabel(value) }))
const permissionAuditResourceTypeOptions = [
  { value: "workspaceMember", label: "工作区成员" },
  { value: "workspaceInvitation", label: "工作区邀请" },
  { value: "app", label: "应用" },
  { value: "appMember", label: "应用成员" },
  { value: "table", label: "表" },
  { value: "tableMember", label: "表成员" },
  { value: "field", label: "字段" },
  { value: "view", label: "视图" },
  { value: "audit", label: "审计" }
]

const riskActions = ["delete", "import", "export", "download", "copy", "automate", "share", "manage", "dashboard"] as const
const workspaceRoleOptions = [
  { value: "viewer", label: "查看者" },
  { value: "editor", label: "编辑者" },
  { value: "admin", label: "管理员" }
]
const workspaceRoleDescriptions: Record<string, string> = {
  owner: "最高负责人，拥有全部治理权限，不能在成员页被移除。",
  admin: "管理成员、权限、资源和审计，适合真正负责治理的人。",
  editor: "可编辑工作区开放资源，但不能管理成员和权限。",
  viewer: "默认只读访问工作区开放资源，私有资源需单独授权。"
}
const memberRoleOptions = [
  { value: "none", label: "无显式授权" },
  { value: "viewer", label: "查看者" },
  { value: "editor", label: "编辑者" },
  { value: "manager", label: "管理者" }
]
const visibilityOptions = [
  { value: "workspace", label: "工作区可见" },
  { value: "private", label: "仅显式授权" }
]
const viewVisibilityOptions = [
  { value: "workspace", label: "工作区可见" },
  { value: "private", label: "仅表管理者" }
]
const dashboardPolicyOptions = [
  { value: "members", label: "应用成员可看" },
  { value: "managers", label: "仅应用管理者" },
  { value: "disabled", label: "关闭仪表盘" }
]
const pageCopyPolicyOptions = [
  { value: "managers", label: "仅应用管理者" },
  { value: "disabled", label: "关闭页面复制" }
]
const recordScopeOptions = [
  { value: "workspace", label: "全部记录" },
  { value: "creator", label: "仅创建人可见" },
  { value: "ownerField", label: "按用户字段分配" },
  { value: "filter", label: "按条件规则" }
]
const recordRoleScopeOptions = [{ value: "", label: "继承表规则" }, ...recordScopeOptions]
const recordRuleRoleOptions = [
  { value: "viewer", label: "查看者" },
  { value: "editor", label: "编辑者" }
]
const recordRuleOperatorOptions = [
  { value: "equals", label: "等于" },
  { value: "notEquals", label: "不等于" },
  { value: "contains", label: "包含" },
  { value: "notContains", label: "不包含" },
  { value: "isEmpty", label: "为空" },
  { value: "isNotEmpty", label: "不为空" },
  { value: "greaterThan", label: "大于" },
  { value: "lessThan", label: "小于" },
  { value: "before", label: "早于" },
  { value: "after", label: "晚于" }
]
const maxRecordRuleConditions = 5
const importPolicyOptions = [
  { value: "members", label: "按编辑权限" },
  { value: "managers", label: "仅管理者" },
  { value: "disabled", label: "关闭导入" }
]
const exportPolicyOptions = [
  { value: "members", label: "按成员权限" },
  { value: "managers", label: "仅管理者" },
  { value: "disabled", label: "关闭导出" }
]
const downloadPolicyOptions = [
  { value: "members", label: "按可见权限" },
  { value: "managers", label: "仅管理者" },
  { value: "disabled", label: "关闭下载" }
]
const deletePolicyOptions = [
  { value: "members", label: "按删除权限" },
  { value: "managers", label: "仅管理者" },
  { value: "disabled", label: "关闭删除" }
]
const copyPolicyOptions = [
  { value: "members", label: "按编辑权限" },
  { value: "managers", label: "仅管理者" },
  { value: "disabled", label: "关闭复制" }
]
const automationPolicyOptions = [
  { value: "managers", label: "仅管理者" },
  { value: "disabled", label: "关闭自动化" }
]
const sharePolicyOptions = [
  { value: "managers", label: "仅管理者" },
  { value: "disabled", label: "关闭分享" }
]
const fieldReadRoleOptions = [
  { value: "viewer", label: "查看者" },
  { value: "editor", label: "编辑者" },
  { value: "manager", label: "管理者" }
]
const permissionTemplateOptions: Array<{ value: PermissionTemplateId; label: string; scope: PermissionTemplateScope; description: string }> = [
  { value: "workspaceViewer", label: "工作区只读", scope: "workspace", description: "查看工作区可见资源，清理显式例外授权" },
  { value: "workspaceEditor", label: "工作区协作者", scope: "workspace", description: "编辑工作区可见数据，清理显式例外授权" },
  { value: "workspaceAdmin", label: "工作区管理员", scope: "workspace", description: "管理工作区资源和成员，清理冗余例外授权" },
  { value: "appViewer", label: "限定应用查看者", scope: "app", description: "收敛为工作区查看者，仅保留目标应用查看授权" },
  { value: "appManager", label: "限定应用管理者", scope: "app", description: "收敛为工作区查看者，仅保留目标应用管理授权" },
  { value: "tableViewer", label: "限定表查看者", scope: "table", description: "收敛为工作区查看者，仅保留目标表查看授权" },
  { value: "tableEditor", label: "限定表数据编辑者", scope: "table", description: "收敛为工作区查看者，仅保留目标表编辑授权" },
  { value: "tableManager", label: "限定表管理者", scope: "table", description: "收敛为工作区查看者，仅保留目标表管理授权" }
]

const resourcePermissionPaneOptions: Array<{ value: ResourcePermissionPane; label: string; description: string }> = [
  { value: "apps", label: "应用授权", description: "应用可见性、成员角色、仪表盘和页面复制" },
  { value: "tables", label: "表访问", description: "表可见性与该成员表角色" },
  { value: "records", label: "记录范围", description: "表默认记录范围和按表角色覆盖规则" },
  { value: "fields", label: "字段与视图", description: "视图可见性、字段矩阵、安全项与选项" },
  { value: "actions", label: "风险动作", description: "删除、导入、导出、下载、复制、自动化和分享开关" }
]

const viewTypeLabels: Record<string, string> = {
  grid: "表格",
  kanban: "看板",
  calendar: "日历",
  gallery: "画廊",
  form: "表单",
  dashboard: "仪表盘"
}

function fieldTypeLabel(type: string) {
  return typeLabels[type] ?? type
}

function workspaceRoleDescription(role: string) {
  return workspaceRoleDescriptions[role] ?? "按当前工作区角色策略生效。"
}

function memberGrantSummaryText(summary?: PermissionOverview["members"][number]["accessSummary"]) {
  if (!summary || (summary.appGrants === 0 && summary.tableGrants === 0)) return "无单独应用/表授权"
  const grants = [`${summary.appGrants} 个应用授权`, `${summary.tableGrants} 个表授权`]
  const privateGrants = summary.privateAppGrants + summary.privateTableGrants
  const managerGrants = summary.appManagerGrants + summary.tableManagerGrants
  const details = []
  if (privateGrants > 0) details.push(`${privateGrants} 个私有资源`)
  if (managerGrants > 0) details.push(`${managerGrants} 个管理者授权`)
  return details.length ? `${grants.join(" · ")}，其中 ${details.join(" · ")}` : grants.join(" · ")
}

function viewTypeLabel(type: string) {
  return viewTypeLabels[type] ?? type
}

function visibilityLabel(value: string) {
  if (value === "private") return "仅显式授权"
  if (value === "workspace") return "工作区可见"
  return value
}

function viewVisibilityLabel(value: string) {
  if (value === "private") return "仅表管理者"
  if (value === "workspace") return "工作区可见"
  return value
}

function dashboardPolicyLabel(value: string) {
  return dashboardPolicyOptions.find((option) => option.value === value)?.label ?? value
}

function pageCopyPolicyLabel(value: string) {
  return pageCopyPolicyOptions.find((option) => option.value === value)?.label ?? value
}

function recordScopeDisplay(value: string) {
  return recordScopeOptions.find((option) => option.value === value)?.label ?? value
}

function importPolicyLabel(value: string) {
  return importPolicyOptions.find((option) => option.value === value)?.label ?? value
}

function exportPolicyLabel(value: string) {
  return exportPolicyOptions.find((option) => option.value === value)?.label ?? value
}

function downloadPolicyLabel(value: string) {
  return downloadPolicyOptions.find((option) => option.value === value)?.label ?? value
}

function deletePolicyLabel(value: string) {
  return deletePolicyOptions.find((option) => option.value === value)?.label ?? value
}

function copyPolicyLabel(value: string) {
  return copyPolicyOptions.find((option) => option.value === value)?.label ?? value
}

function automationPolicyLabel(value: string) {
  return automationPolicyOptions.find((option) => option.value === value)?.label ?? value
}

function sharePolicyLabel(value: string) {
  return sharePolicyOptions.find((option) => option.value === value)?.label ?? value
}

function actionPill(action: string) {
  const risky = riskActions.includes(action as (typeof riskActions)[number])
  return `rounded border px-2 py-0.5 text-xs ${risky ? "border-gold/30 bg-gold/10 text-ink" : "border-line bg-paper text-ink/65"}`
}

function riskLevelLabel(level: GovernanceRiskLevel) {
  if (level === "high") return "高风险"
  if (level === "medium") return "需关注"
  return "提示"
}

function riskLevelClass(level: GovernanceRiskLevel) {
  if (level === "high") return "border-berry/30 bg-berry/10 text-berry"
  if (level === "medium") return "border-gold/35 bg-gold/10 text-ink"
  return "border-line bg-paper text-ink/60"
}

function colorClass(color?: string | null) {
  if (color === "berry") return "bg-berry text-white"
  if (color === "sky") return "bg-sky text-white"
  if (color === "gold") return "bg-gold text-white"
  return "bg-moss text-white"
}

function safePercent(value: number, total: number) {
  if (!total) return 0
  return Math.round((value / total) * 100)
}

function itemNames(items: Array<{ name: string }>, max = 3) {
  if (items.length === 0) return "无"
  const names = items.slice(0, max).map((item) => item.name)
  return items.length > max ? `${names.join("、")} 等 ${items.length} 项` : names.join("、")
}

function tableDataScopeText(table: PermissionPreviewTable) {
  const parts = [
    `记录 ${table.records.visible}/${table.records.total}`,
    `字段 ${table.fields.visible}/${table.fields.total}`,
    `视图 ${table.views.visible}/${table.views.total}`
  ]
  return parts.join(" · ")
}

function tableRiskActionText(table: PermissionPreviewTable) {
  const actions = table.actions.filter((action) => riskActions.includes(action as (typeof riskActions)[number]))
  return actions.length ? actions.map((action) => actionLabels[action] ?? action).join("、") : "无高风险动作"
}

function canManageRole(role?: string) {
  return role === "owner" || role === "admin"
}

function auditActionLabel(action: string) {
  if (action === "member.upserted") return "维护工作区成员"
  if (action === "member.invited") return "邀请工作区成员"
  if (action === "member.invitation.accepted") return "接受工作区邀请"
  if (action === "member.invitation.cancelled") return "取消工作区邀请"
  if (action === "member.removed") return "移除工作区成员"
  if (action === "member.owner.transferred") return "转移工作区所有者"
  if (action === "app.access.updated") return "更新应用访问规则"
  if (action === "app.member.upserted") return "维护应用成员"
  if (action === "app.member.removed") return "移除应用成员"
  if (action === "table.access.updated") return "更新表访问规则"
  if (action === "table.member.upserted") return "维护表成员"
  if (action === "table.member.removed") return "移除表成员"
  if (action === "field.created") return "创建字段"
  if (action === "view.updated") return "更新视图设置"
  if (action === "field.updated") return "更新字段设置"
  if (action === "audit.retention.pruned") return "清理权限审计"
  return action
}

function auditResourceTypeLabel(value?: string | null) {
  if (!value) return "资源"
  return permissionAuditResourceTypeOptions.find((option) => option.value === value)?.label ?? value
}

function shortDate(value: string) {
  return new Date(value).toLocaleString("zh-CN", { month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" })
}

function auditDetail(activity: PermissionOverview["audit"][number], overview: PermissionOverview | null) {
  const payload = activity.payload ?? {}
  const email = typeof payload.email === "string" ? payload.email : ""
  const role = typeof payload.role === "string" ? payload.role : ""
  const visibility = typeof payload.visibility === "string" ? payload.visibility : ""
  const appId = typeof payload.appId === "string" ? payload.appId : ""
  const appName = overview?.preview.apps.find((app) => app.id === appId)?.name
  const fieldId = typeof payload.fieldId === "string" ? payload.fieldId : ""
  const fieldName = typeof payload.name === "string" ? payload.name : fieldId
  const roleLabel = role === "manager" ? memberRoleLabel(role) : workspaceRoleLabel(role)
  if (email && role) return `${email} · ${roleLabel}`
  if (email) return email
  if (appName && typeof payload.dashboardPolicy === "string") return `${appName} · 仪表盘：${dashboardPolicyLabel(payload.dashboardPolicy)}`
  if (appName && typeof payload.pageCopyPolicy === "string") return `${appName} · 页面复制：${pageCopyPolicyLabel(payload.pageCopyPolicy)}`
  if (appName && visibility) return `${appName} · ${visibilityLabel(visibility)}`
  if (activity.action === "view.updated" && activity.table?.name && visibility) return `${activity.table.name} · 视图：${viewVisibilityLabel(visibility)}`
  if (activity.table?.name && visibility) return `${activity.table.name} · ${visibilityLabel(visibility)}`
  if (activity.table?.name && typeof payload.recordScope === "string") return `${activity.table.name} · 记录范围：${recordScopeDisplay(payload.recordScope)}`
  if (activity.table?.name && payload.recordRule) return `${activity.table.name} · 记录条件规则`
  if (activity.table?.name && typeof payload.importPolicy === "string") return `${activity.table.name} · 导入：${importPolicyLabel(payload.importPolicy)}`
  if (activity.table?.name && typeof payload.exportPolicy === "string") return `${activity.table.name} · 导出：${exportPolicyLabel(payload.exportPolicy)}`
  if (activity.table?.name && typeof payload.downloadPolicy === "string") return `${activity.table.name} · 附件下载：${downloadPolicyLabel(payload.downloadPolicy)}`
  if (activity.table?.name && typeof payload.deletePolicy === "string") return `${activity.table.name} · 记录删除：${deletePolicyLabel(payload.deletePolicy)}`
  if (activity.table?.name && typeof payload.copyPolicy === "string") return `${activity.table.name} · 复制：${copyPolicyLabel(payload.copyPolicy)}`
  if (activity.table?.name && typeof payload.automationPolicy === "string") return `${activity.table.name} · 自动化：${automationPolicyLabel(payload.automationPolicy)}`
  if (activity.table?.name && typeof payload.sharePolicy === "string") return `${activity.table.name} · 分享：${sharePolicyLabel(payload.sharePolicy)}`
  if (fieldName && (payload.before || payload.after)) return `${fieldName} · 权限策略变更`
  if (fieldName && typeof payload.visibility === "string") return `${fieldName} · ${visibilityLabel(payload.visibility)}`
  if (activity.action === "audit.retention.pruned" && typeof payload.retentionDays === "number") return `保留 ${payload.retentionDays} 天 · 清理 ${payload.deletedCount ?? 0} 条`
  return appName ?? activity.table?.name ?? ""
}

function auditSnapshot(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null
}

function auditPayloadHas(activity: PermissionAuditItem, key: string) {
  return Object.prototype.hasOwnProperty.call(activity.payload ?? {}, key)
}

function auditPayloadHasAny(activity: PermissionAuditItem, keys: string[]) {
  return keys.some((key) => auditPayloadHas(activity, key))
}

function canRollbackAudit(activity: PermissionAuditItem) {
  const before = auditSnapshot(activity.payload?.before)
  const after = auditSnapshot(activity.payload?.after)
  if (activity.action === "member.upserted" || activity.action === "app.member.upserted" || activity.action === "table.member.upserted") {
    return typeof activity.payload?.email === "string" && Boolean(before || after)
  }
  if (activity.action === "member.removed" || activity.action === "app.member.removed" || activity.action === "table.member.removed") {
    return typeof activity.payload?.email === "string" && Boolean(before)
  }
  if (!before) return false
  if (activity.action === "app.access.updated") return auditPayloadHasAny(activity, ["visibility", "dashboardPolicy", "pageCopyPolicy"])
  if (activity.action === "table.access.updated") {
    return auditPayloadHasAny(activity, [
      "visibility",
      "recordScope",
      "recordOwnerFieldId",
      "recordRule",
      "recordRoleRules",
      "importPolicy",
      "exportPolicy",
      "downloadPolicy",
      "deletePolicy",
      "copyPolicy",
      "automationPolicy",
      "sharePolicy"
    ])
  }
  if (activity.action === "field.updated") return auditPayloadHasAny(activity, ["visibility", "readRoles", "updateRoles", "manageRoles", "name", "config", "isRequired", "sortOrder"])
  if (activity.action === "view.updated") return auditPayloadHas(activity, "visibility")
  return false
}

function auditKeyLabel(key: string) {
  const labels: Record<string, string> = {
    role: "角色",
    status: "状态",
    expiresAt: "过期时间",
    visibility: "可见性",
    dashboardPolicy: "仪表盘",
    pageCopyPolicy: "页面复制",
    recordScope: "记录范围",
    recordOwnerFieldId: "负责人字段",
    recordRule: "条件规则",
    importPolicy: "导入",
    exportPolicy: "导出",
    downloadPolicy: "附件下载",
    deletePolicy: "记录删除",
    copyPolicy: "复制",
    automationPolicy: "自动化",
    sharePolicy: "分享",
    readRoles: "可查看",
    updateRoles: "可编辑",
    manageRoles: "可管理",
    name: "名称",
    config: "字段配置",
    isRequired: "必填",
    sortOrder: "排序",
    totalCount: "审计总数",
    expiredCount: "过期数量",
    retainedCount: "保留数量",
    deletedCount: "清理数量",
    oldestCreatedAt: "最早记录"
  }
  return labels[key] ?? key
}

function roleListLabel(value: unknown) {
  if (!Array.isArray(value)) return ""
  return value.map((item) => (typeof item === "string" ? memberRoleLabel(item) : String(item))).join("、")
}

function isRecordFilterRule(value: unknown): value is RecordFilterRule {
  return Boolean(value && typeof value === "object" && !Array.isArray(value) && Array.isArray((value as RecordFilterRule).conditions))
}

function isRecordFilterCondition(value: unknown): value is RecordFilterCondition {
  return Boolean(value && typeof value === "object" && !Array.isArray(value) && typeof (value as RecordFilterCondition).fieldId === "string")
}

function recordRuleConditions(value: unknown): RecordFilterCondition[] {
  if (!isRecordFilterRule(value)) return []
  return value.conditions?.flatMap((condition) => (isRecordFilterCondition(condition) ? [condition] : recordRuleConditions(condition))) ?? []
}

function recordRuleGroupCount(value: unknown): number {
  if (!isRecordFilterRule(value)) return 0
  return 1 + (value.conditions ?? []).reduce((total, condition) => total + (isRecordFilterCondition(condition) ? 0 : recordRuleGroupCount(condition)), 0)
}

function recordRuleJson(value: unknown) {
  const rule = isRecordFilterRule(value) ? value : { operator: "and", conditions: [] }
  return JSON.stringify(rule, null, 2)
}

function recordRuleLabel(value: unknown) {
  const rule = isRecordFilterRule(value) ? value : null
  const conditions = recordRuleConditions(value).length
  if (!conditions) return "无"
  const groups = recordRuleGroupCount(value)
  if (groups > 1) return `${conditions} 个条件 · ${groups} 组 · 顶层${rule?.operator === "or" ? "任一满足" : "全部满足"}`
  return `${conditions} 个条件 · ${rule?.operator === "or" ? "任一满足" : "全部满足"}`
}

function fieldConfigLabel(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return "无"
  const options = (value as { options?: unknown }).options
  if (Array.isArray(options)) {
    const labels = options
      .map((option) => (option && typeof option === "object" && "label" in option ? String((option as { label?: unknown }).label ?? "") : ""))
      .filter(Boolean)
      .slice(0, 4)
    const suffix = options.length > labels.length ? `等 ${options.length} 项` : `${options.length} 项`
    return labels.length ? `${labels.join("、")}（${suffix}）` : `${options.length} 项`
  }
  return JSON.stringify(value)
}

function recordRuleOperatorLabel(value: string | undefined) {
  return value === "or" ? "任一满足" : "全部满足"
}

function recordRuleConditionLabel(index: number) {
  return `条件 ${index + 1}`
}

function auditValueLabel(key: string, value: unknown) {
  if (value === null || value === undefined) return "无"
  if (key === "visibility") return visibilityLabel(String(value))
  if (key === "dashboardPolicy") return dashboardPolicyLabel(String(value))
  if (key === "pageCopyPolicy") return pageCopyPolicyLabel(String(value))
  if (key === "recordScope") return recordScopeDisplay(String(value))
  if (key === "importPolicy") return importPolicyLabel(String(value))
  if (key === "exportPolicy") return exportPolicyLabel(String(value))
  if (key === "downloadPolicy") return downloadPolicyLabel(String(value))
  if (key === "deletePolicy") return deletePolicyLabel(String(value))
  if (key === "copyPolicy") return copyPolicyLabel(String(value))
  if (key === "automationPolicy") return automationPolicyLabel(String(value))
  if (key === "sharePolicy") return sharePolicyLabel(String(value))
  if (key === "readRoles" || key === "updateRoles" || key === "manageRoles") return roleListLabel(value) || "无"
  if (key === "recordRule") return recordRuleLabel(value)
  if (key === "config") return fieldConfigLabel(value)
  if (typeof value === "boolean") return value ? "是" : "否"
  if (Array.isArray(value)) return value.map(String).join("、")
  if (typeof value === "object") return JSON.stringify(value)
  return String(value)
}

function sameAuditValue(left: unknown, right: unknown) {
  return JSON.stringify(left ?? null) === JSON.stringify(right ?? null)
}

function signedDelta(value: number) {
  if (value === 0) return "0"
  return `${value > 0 ? "+" : ""}${value}`
}

function roleImpactConfirmMessage(impact: WorkspaceRoleImpact) {
  const added = impact.delta.workspaceActionsAdded.map((action) => actionLabels[action] ?? action)
  const removed = impact.delta.workspaceActionsRemoved.map((action) => actionLabels[action] ?? action)
  return [
    `确认将工作区角色从“${workspaceRoleLabel(impact.before.workspaceRole)}”改为“${workspaceRoleLabel(impact.after.workspaceRole)}”？`,
    added.length ? `新增工作区动作：${added.join("、")}` : "",
    removed.length ? `移除工作区动作：${removed.join("、")}` : "",
    `应用可见 ${impact.before.apps.visible}/${impact.before.apps.total} -> ${impact.after.apps.visible}/${impact.after.apps.total}（${signedDelta(impact.delta.appsVisible)}），可管理 ${signedDelta(impact.delta.appsManageable)}，可复制页面 ${signedDelta(impact.delta.appPagesCopyable)}。`,
    `表可见 ${impact.before.tables.visible}/${impact.before.tables.total} -> ${impact.after.tables.visible}/${impact.after.tables.total}（${signedDelta(impact.delta.tablesVisible)}），可管理 ${signedDelta(impact.delta.tablesManageable)}，可导入 ${signedDelta(impact.delta.tablesImportable)}，可删除 ${signedDelta(impact.delta.tablesDeletable)}，可下载附件 ${signedDelta(impact.delta.tablesDownloadable)}，可复制 ${signedDelta(impact.delta.tablesCopyable)}，可管理自动化 ${signedDelta(impact.delta.tablesAutomatable)}。`,
    `字段可见 ${signedDelta(impact.delta.fieldsVisible)}，字段可编辑 ${signedDelta(impact.delta.fieldsEditable)}，记录可见 ${signedDelta(impact.delta.recordsVisible)}。`
  ]
    .filter(Boolean)
    .join("\n")
}

function isAppImpact(impact: PermissionImpact): impact is AppPermissionImpact {
  return impact.type === "appAccess" || impact.type === "appMember"
}

function tableImpactConfirmMessage(impact: TablePermissionImpact) {
  const added = impact.delta.actionsAdded.map((action) => actionLabels[action] ?? action)
  const removed = impact.delta.actionsRemoved.map((action) => actionLabels[action] ?? action)
  const targetLabel = {
    tableAccess: "表访问规则",
    tableMember: "表成员角色",
    fieldAccess: "字段权限",
    viewAccess: "视图可见性"
  }[impact.type]
  return [
    `确认保存这项${targetLabel}变更？`,
    impact.delta.visibilityChanged ? `表可见性：${impact.before.visible ? "可见" : "不可见"} -> ${impact.after.visible ? "可见" : "不可见"}` : "",
    added.length ? `新增动作：${added.join("、")}` : "",
    removed.length ? `移除动作：${removed.join("、")}` : "",
    impact.delta.requiredChanged ? "字段必填约束会变化，保存后记录创建和编辑会按新规则校验。" : "",
    `字段可见 ${impact.before.fields.visible}/${impact.before.fields.total} -> ${impact.after.fields.visible}/${impact.after.fields.total}（${signedDelta(impact.delta.fields)}），字段可编辑 ${impact.before.fields.editable ?? 0} -> ${impact.after.fields.editable ?? 0}（${signedDelta(impact.delta.editableFields ?? 0)}），可维护安全项 ${impact.before.fields.manageable ?? 0} -> ${impact.after.fields.manageable ?? 0}（${signedDelta(impact.delta.manageableFields ?? 0)}）。`,
    `视图可见 ${impact.before.views.visible}/${impact.before.views.total} -> ${impact.after.views.visible}/${impact.after.views.total}（${signedDelta(impact.delta.views)}）。`,
    `记录可见 ${impact.before.records.visible}/${impact.before.records.total} -> ${impact.after.records.visible}/${impact.after.records.total}（${signedDelta(impact.delta.records)}）。`
  ]
    .filter(Boolean)
    .join("\n")
}

function appImpactConfirmMessage(impact: AppPermissionImpact) {
  const added = impact.delta.actionsAdded.map((action) => actionLabels[action] ?? action)
  const removed = impact.delta.actionsRemoved.map((action) => actionLabels[action] ?? action)
  const targetLabel = impact.type === "appMember" ? "应用成员角色" : "应用访问规则"
  return [
    `确认保存这项${targetLabel}变更？`,
    impact.delta.visibilityChanged ? `应用可见性：${impact.before.visible ? "可见" : "不可见"} -> ${impact.after.visible ? "可见" : "不可见"}` : "",
    impact.delta.manageableChanged ? `管理能力：${impact.before.actions.includes("manage") ? "可管理" : "不可管理"} -> ${impact.after.actions.includes("manage") ? "可管理" : "不可管理"}` : "",
    impact.delta.copyChanged ? `页面复制：${impact.before.actions.includes("copy") ? "可复制" : "不可复制"} -> ${impact.after.actions.includes("copy") ? "可复制" : "不可复制"}` : "",
    impact.delta.dashboardChanged ? `仪表盘入口：${impact.before.actions.includes("dashboard") ? "可进入" : "不可进入"} -> ${impact.after.actions.includes("dashboard") ? "可进入" : "不可进入"}` : "",
    added.length ? `新增动作：${added.join("、")}` : "",
    removed.length ? `移除动作：${removed.join("、")}` : ""
  ]
    .filter(Boolean)
    .join("\n")
}

function templateRoleLabel(role: string | null, scope: PermissionTemplateScope = "workspace") {
  if (!role) return "无显式授权"
  return scope === "workspace" ? workspaceRoleLabel(role) : memberRoleLabel(role)
}

function templateChangeLabel(change: PermissionTemplateRoleChange, scope: PermissionTemplateScope) {
  return `${change.name}：${templateRoleLabel(change.beforeRole, scope)} -> ${templateRoleLabel(change.afterRole, scope)}`
}

function permissionTemplateConfirmMessage(plan: PermissionTemplatePlan) {
  const lines = [
    `确认应用“${plan.template.name}”到 ${plan.member.name || plan.member.email}？`,
    plan.changes.workspaceRoleChanged
      ? `工作区角色：${workspaceRoleLabel(plan.member.beforeWorkspaceRole)} -> ${workspaceRoleLabel(plan.member.afterWorkspaceRole)}`
      : "",
    plan.summary.appRolesChanged ? `应用角色变更：${plan.summary.appRolesChanged} 项` : "",
    plan.summary.tableRolesChanged ? `表角色变更：${plan.summary.tableRolesChanged} 项` : "",
    plan.summary.explicitRolesRemoved ? `清理显式例外授权：${plan.summary.explicitRolesRemoved} 项` : "",
    ...plan.warnings
  ]
  return lines.filter(Boolean).join("\n")
}

function auditDiffs(activity: PermissionOverview["audit"][number]) {
  const before = auditSnapshot(activity.payload?.before)
  const after = auditSnapshot(activity.payload?.after)
  if (!before && !after) return []
  const keys = new Set([...Object.keys(before ?? {}), ...Object.keys(after ?? {})])
  return [...keys]
    .filter((key) => !sameAuditValue(before?.[key], after?.[key]))
    .map((key) => ({
      key,
      label: auditKeyLabel(key),
      before: auditValueLabel(key, before?.[key]),
      after: auditValueLabel(key, after?.[key])
    }))
}

function PermissionResourcePagination({
  page,
  pageCount,
  start,
  end,
  total,
  onPageChange
}: {
  page: number
  pageCount: number
  start: number
  end: number
  total: number
  onPageChange: (page: number) => void
}) {
  if (total === 0) return null
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-4 py-2 text-xs text-ink/55">
      <span>
        显示 {start}-{end} / {total}
      </span>
      <div className="flex items-center gap-2">
        <Button
          type="button"
          variant="ghost"
          className="h-8 px-2 text-xs disabled:cursor-not-allowed disabled:opacity-40"
          icon={<ChevronLeft size={14} />}
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
        >
          上一页
        </Button>
        <span className="min-w-12 text-center text-ink/45">
          {page}/{pageCount}
        </span>
        <Button
          type="button"
          variant="ghost"
          className="h-8 px-2 text-xs disabled:cursor-not-allowed disabled:opacity-40"
          icon={<ChevronRight size={14} />}
          disabled={page >= pageCount}
          onClick={() => onPageChange(page + 1)}
        >
          下一页
        </Button>
      </div>
    </div>
  )
}

function PermissionResourceContextPanel({
  members,
  selectedMember,
  selectedUserId,
  canEditPermissions,
  loading,
  onUserChange
}: {
  members: PermissionOverview["members"]
  selectedMember?: PermissionOverview["members"][number]
  selectedUserId: string
  canEditPermissions: boolean
  loading: boolean
  onUserChange: (userId: string) => void
}) {
  const displayName = selectedMember?.user.name || selectedMember?.user.email || "未选择成员"
  const email = selectedMember?.user.email || "请选择成员"
  const initial = displayName.slice(0, 1).toUpperCase()
  const isOwner = selectedMember?.role === "owner"
  return (
    <section className="rounded-md border border-line bg-white">
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-md bg-moss text-sm font-semibold text-white">
            {initial}
          </span>
          <div className="min-w-0">
            <p className="text-xs text-ink/45">当前预览成员</p>
            <div className="mt-1 flex flex-wrap items-center gap-2">
              <h2 className="truncate text-base font-semibold text-ink">{displayName}</h2>
              {selectedMember ? <span className="rounded bg-paper px-2 py-1 text-xs text-ink/55">{workspaceRoleLabel(selectedMember.role)}</span> : null}
              {isOwner ? <span className="rounded bg-gold/10 px-2 py-1 text-xs text-ink/55">所有者保护</span> : null}
            </div>
            <p className="mt-1 truncate text-xs text-ink/45">{email}</p>
          </div>
        </div>
        <label className="w-full text-xs text-ink/45 sm:w-72">
          <span className="mb-1 block">切换成员</span>
          <Select value={selectedUserId} onChange={(event) => onUserChange(event.target.value)} disabled={loading || members.length === 0}>
            {members.map((member) => (
              <option key={member.userId} value={member.userId}>
                {member.user.name || member.user.email} · {workspaceRoleLabel(member.role)}
              </option>
            ))}
          </Select>
        </label>
      </div>
      <div className="border-t border-line bg-paper px-4 py-2 text-xs text-ink/55">
        {canEditPermissions
          ? "成员显式角色以当前成员为目标；应用可见性、表可见性和风险动作策略会影响对应资源。"
          : "当前登录账号没有权限编辑授权，只能查看该成员的有效权限。"}
      </div>
    </section>
  )
}

export function WorkspacePermissionsClient({ workspaceId }: { workspaceId: string }) {
  const router = useRouter()
  const searchParams = useSearchParams()
  const permissionQueryString = searchParams.toString()
  const focusTableId = searchParams.get("tableId")
  const focusAppId = searchParams.get("appId")
  const selectedUserIdParam = searchParams.get("userId") ?? ""
  const [activeSection, setActiveSection] = useState<PermissionSection>(() => permissionSectionFromValue(searchParams.get("section"), focusTableId ?? focusAppId))
  const [activeResourcePane, setActiveResourcePane] = useState<ResourcePermissionPane>(() => resourcePermissionPaneFromValue(searchParams.get("pane"), focusTableId, focusAppId))
  const [user, setUser] = useState<User | null>(null)
  const [overview, setOverview] = useState<PermissionOverview | null>(null)
  const [selectedUserId, setSelectedUserId] = useState(selectedUserIdParam)
  const [inviteEmail, setInviteEmail] = useState("")
  const [inviteRole, setInviteRole] = useState("viewer")
  const [memberFilter, setMemberFilter] = useState("")
  const [appFilter, setAppFilter] = useState("")
  const [tableFilter, setTableFilter] = useState("")
  const [appPage, setAppPage] = useState(1)
  const [tablePage, setTablePage] = useState(1)
  const [auditItems, setAuditItems] = useState<PermissionAuditItem[]>([])
  const [auditActions, setAuditActions] = useState<PermissionAuditResponse["actions"]>(permissionAuditActionOptions)
  const [auditResourceTypes, setAuditResourceTypes] = useState<PermissionAuditResponse["resourceTypes"]>(permissionAuditResourceTypeOptions)
  const [auditFilters, setAuditFilters] = useState<AuditFilters>(() => auditFiltersFromParams(searchParams))
  const [auditLoading, setAuditLoading] = useState(false)
  const [auditRetention, setAuditRetention] = useState<PermissionAuditRetention | null>(null)
  const [retentionDaysInput, setRetentionDaysInput] = useState("")
  const [loading, setLoading] = useState(true)
  const [savingKey, setSavingKey] = useState("")
  const [error, setError] = useState("")
  const [notice, setNotice] = useState("")
  const [impact, setImpact] = useState<PermissionImpact | null>(null)
  const [memberSavingId, setMemberSavingId] = useState("")
  const [invitationSavingId, setInvitationSavingId] = useState("")
  const [templateId, setTemplateId] = useState<PermissionTemplateId>("workspaceViewer")
  const [templateAppId, setTemplateAppId] = useState("")
  const [templateTableId, setTemplateTableId] = useState("")
  const [templatePlan, setTemplatePlan] = useState<PermissionTemplatePlan | null>(null)

  async function load(nextUserId = selectedUserId) {
    setLoading(true)
    setError("")
    setNotice("")
    try {
      const me = await apiFetch<{ user: User }>("/api/auth/me")
      setUser(me.user)
      const query = nextUserId ? `?userId=${encodeURIComponent(nextUserId)}` : ""
      const result = await apiFetch<PermissionOverview>(`/api/workspaces/${workspaceId}/permissions${query}`)
      setOverview(result)
      setSelectedUserId(result.preview.user.id)
      const retentionResult = await apiFetch<{ retention: PermissionAuditRetention }>(`/api/workspaces/${workspaceId}/permissions/audit/retention`)
      setAuditRetention(retentionResult.retention)
      setRetentionDaysInput(String(retentionResult.retention.retentionDays))
      const params = currentPermissionQuery()
      const section = permissionSectionFromValue(params.get("section"), params.get("tableId") ?? params.get("appId"))
      const urlAuditFilters = auditFiltersFromParams(params)
      if (section !== "audit" || !hasAuditFilters(urlAuditFilters)) {
        setAuditItems(result.audit)
      }
      setImpact(null)
      setTemplatePlan(null)
    } catch (err) {
      if (err instanceof Error && "status" in err && (err as { status?: number }).status === 401) {
        router.replace("/auth/login")
        return
      }
      if (nextUserId && err instanceof Error && err.message === "User is not a workspace member") {
        const params = currentPermissionQuery()
        if (params.get("userId") === nextUserId) {
          params.delete("userId")
          navigatePermissionQuery(params, "replace")
        }
        await load("")
        setNotice("链接中的成员已不在工作区，已切换到当前用户。")
        return
      }
      setError(formatError(err))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void load(selectedUserIdParam)
  }, [selectedUserIdParam, workspaceId])

  useEffect(() => {
    const params = new URLSearchParams(permissionQueryString)
    setActiveSection(permissionSectionFromValue(params.get("section"), focusTableId ?? focusAppId))
    setActiveResourcePane(resourcePermissionPaneFromValue(params.get("pane"), focusTableId, focusAppId))
    setAuditFilters(auditFiltersFromParams(params))
  }, [focusAppId, focusTableId, permissionQueryString])

  useEffect(() => {
    const params = new URLSearchParams(permissionQueryString)
    if (permissionSectionFromValue(params.get("section"), focusTableId ?? focusAppId) === "audit") {
      void loadAudit(auditFiltersFromParams(params))
    }
  }, [focusAppId, focusTableId, permissionQueryString, workspaceId])

  useEffect(() => {
    setTemplatePlan(null)
  }, [selectedUserId, templateId, templateAppId, templateTableId])

  function navigatePermissionQuery(params: URLSearchParams, method: "push" | "replace" = "push") {
    const query = params.toString()
    const href = query ? `/workspaces/${workspaceId}/permissions?${query}` : `/workspaces/${workspaceId}/permissions`
    if (method === "replace") {
      router.replace(href, { scroll: false })
      return
    }
    router.push(href, { scroll: false })
  }

  function currentPermissionQuery() {
    if (typeof window !== "undefined") return new URLSearchParams(window.location.search)
    return new URLSearchParams(permissionQueryString)
  }

  function switchSection(section: PermissionSection) {
    setActiveSection(section)
    const params = currentPermissionQuery()
    applyPermissionSectionParams(params, section, activeResourcePane)
    navigatePermissionQuery(params)
  }

  function switchResourcePane(pane: ResourcePermissionPane) {
    setActiveSection("resources")
    setActiveResourcePane(pane)
    const params = currentPermissionQuery()
    applyResourcePaneParams(params, pane)
    navigatePermissionQuery(params)
  }

  function switchPermissionUser(userId: string, method: "push" | "replace" = "push") {
    setSelectedUserId(userId)
    const params = currentPermissionQuery()
    if (userId) {
      params.set("userId", userId)
    } else {
      params.delete("userId")
    }
    navigatePermissionQuery(params, method)
  }

  function syncAuditFiltersToUrl(filters: AuditFilters, method: "push" | "replace" = "push") {
    const params = currentPermissionQuery()
    params.set("section", "audit")
    params.delete("pane")
    clearPermissionResourceFocus(params)
    writeAuditFiltersToParams(params, filters)
    navigatePermissionQuery(params, method)
  }

  function navigateAuditResource(activity: PermissionAuditItem) {
    const target = auditResourceTarget(activity)
    if (!target) return
    const params = currentPermissionQuery()
    applyAuditResourceTargetParams(params, target)
    if (target.section === "members") {
      setMemberFilter("")
    } else {
      if (target.pane === "apps") setAppFilter("")
      if (target.pane !== "apps") setTableFilter("")
    }
    navigatePermissionQuery(params)
  }

  function clearFocusedResource() {
    const params = currentPermissionQuery()
    clearPermissionResourceFocus(params)
    navigatePermissionQuery(params)
  }

  const filteredTables = useMemo(() => {
    const text = tableFilter.trim().toLocaleLowerCase()
    const tables = overview?.preview.tables ?? []
    const ordered = focusTableId ? [...tables].sort((a, b) => (a.id === focusTableId ? -1 : b.id === focusTableId ? 1 : 0)) : tables
    if (!text) return ordered
    return ordered.filter((table) => `${table.baseName} ${table.name}`.toLocaleLowerCase().includes(text))
  }, [focusTableId, overview?.preview.tables, tableFilter])

  const filteredApps = useMemo(() => {
    const text = appFilter.trim().toLocaleLowerCase()
    const apps = overview?.preview.apps ?? []
    const ordered = focusAppId ? [...apps].sort((a, b) => (a.id === focusAppId ? -1 : b.id === focusAppId ? 1 : 0)) : apps
    if (!text) return ordered
    return ordered.filter((app) => `${app.name} ${app.baseName ?? ""}`.toLocaleLowerCase().includes(text))
  }, [appFilter, focusAppId, overview?.preview.apps])

  const filteredMembers = useMemo(() => {
    const text = memberFilter.trim().toLocaleLowerCase()
    const members = overview?.members ?? []
    if (!text) return members
    return members.filter((member) =>
      `${member.user.name ?? ""} ${member.user.email} ${workspaceRoleLabel(member.role)} ${member.role} ${memberGrantSummaryText(member.accessSummary)}`.toLocaleLowerCase().includes(text)
    )
  }, [memberFilter, overview?.members])

  const appPagination = useMemo(() => paginatePermissionItems(filteredApps, appPage), [appPage, filteredApps])
  const tablePagination = useMemo(() => paginatePermissionItems(filteredTables, tablePage), [filteredTables, tablePage])

  useEffect(() => {
    setAppPage(1)
  }, [appFilter, focusAppId, selectedUserId])

  useEffect(() => {
    setTablePage(1)
  }, [activeResourcePane, focusTableId, selectedUserId, tableFilter])

  useEffect(() => {
    if (appPagination.page !== appPage) setAppPage(appPagination.page)
  }, [appPage, appPagination.page])

  useEffect(() => {
    if (tablePagination.page !== tablePage) setTablePage(tablePagination.page)
  }, [tablePage, tablePagination.page])

  const preview = overview?.preview
  const summary = preview?.summary
  const selectedMember = overview?.members.find((member) => member.userId === selectedUserId)
  const currentMember = overview?.members.find((member) => member.userId === user?.id)
  const canEditPermissions = canManageRole(currentMember?.role)
  const canTransferOwnership = currentMember?.role === "owner" && currentMember.userId === overview?.workspace.ownerId
  const selectedEmail = selectedMember?.user.email ?? preview?.user.email ?? ""
  const focusedApp = focusAppId ? preview?.apps.find((app) => app.id === focusAppId) : undefined
  const focusedTable = focusTableId ? preview?.tables.find((table) => table.id === focusTableId) : undefined
  const selectedTemplate = permissionTemplateOptions.find((option) => option.value === templateId) ?? permissionTemplateOptions[0]!
  const selectedTemplateAppId = templateAppId || preview?.apps[0]?.id || ""
  const selectedTemplateTableId = templateTableId || filteredTables[0]?.id || preview?.tables[0]?.id || ""
  const selectedTemplateTargetReady = selectedTemplate.scope === "workspace" || (selectedTemplate.scope === "app" ? Boolean(selectedTemplateAppId) : Boolean(selectedTemplateTableId))
  const canUsePermissionTemplate = canEditPermissions && Boolean(selectedUserId) && selectedMember?.role !== "owner"
  const activeAuditFilterBadges = useMemo(() => {
    const badges: Array<{ key: AuditFilterKey; label: string; value: string }> = []
    const members = overview?.members ?? []
    const tables = overview?.preview.tables ?? []
    if (auditFilters.action) {
      badges.push({ key: "action", label: "动作", value: auditActionLabel(auditFilters.action) })
    }
    if (auditFilters.actorId) {
      const member = members.find((item) => item.userId === auditFilters.actorId)
      badges.push({ key: "actorId", label: "操作者", value: member?.user.name || member?.user.email || auditFilters.actorId })
    }
    if (auditFilters.tableId) {
      const table = tables.find((item) => item.id === auditFilters.tableId)
      badges.push({ key: "tableId", label: "表", value: table ? `${table.baseName} / ${table.name}` : auditFilters.tableId })
    }
    if (auditFilters.resourceType) {
      const resourceType = auditResourceTypes.find((item) => item.value === auditFilters.resourceType)
      badges.push({ key: "resourceType", label: "资源", value: resourceType?.label ?? auditResourceTypeLabel(auditFilters.resourceType) })
    }
    if (auditFilters.resourceId.trim()) {
      badges.push({ key: "resourceId", label: "资源 ID", value: auditFilters.resourceId.trim() })
    }
    if (auditFilters.q.trim()) {
      badges.push({ key: "q", label: "关键词", value: auditFilters.q.trim() })
    }
    return badges
  }, [auditFilters, auditResourceTypes, overview?.members, overview?.preview.tables])
  const governance = useMemo(() => {
    if (!overview) return null
    const apps = overview.preview.apps
    const tables = overview.preview.tables
    const fields = tables.flatMap((table) => table.fields.items)
    const views = tables.flatMap((table) => table.views.items)
    const roleCounts = {
      owner: overview.members.filter((member) => member.role === "owner").length,
      admin: overview.members.filter((member) => member.role === "admin").length,
      editor: overview.members.filter((member) => member.role === "editor").length,
      viewer: overview.members.filter((member) => member.role === "viewer").length
    }
    const ownerIntegrity = workspaceOwnerIntegrity(overview.workspace, overview.members)
    const resourceStats = {
      appsWorkspace: apps.filter((app) => app.visibility === "workspace").length,
      appsPrivate: apps.filter((app) => app.visibility === "private").length,
      dashboardMembers: apps.filter((app) => app.dashboardPolicy === "members").length,
      dashboardManagers: apps.filter((app) => app.dashboardPolicy === "managers").length,
      dashboardDisabled: apps.filter((app) => app.dashboardPolicy === "disabled").length,
      pageCopyManagers: apps.filter((app) => app.pageCopyPolicy === "managers").length,
      pageCopyDisabled: apps.filter((app) => app.pageCopyPolicy === "disabled").length,
      tablesWorkspace: tables.filter((table) => table.visibility === "workspace").length,
      tablesPrivate: tables.filter((table) => table.visibility === "private").length
    }
    const dataStats = {
      recordAll: tables.filter((table) => table.recordScope === "workspace").length,
      recordRestricted: tables.filter((table) => table.recordScope !== "workspace").length,
      recordRoleOverrides: tables.reduce((sum, table) => sum + Object.values(table.recordRoleRules ?? {}).filter(Boolean).length, 0),
      privateViews: views.filter((view) => view.visibility === "private").length,
      roleManagedFields: fields.filter((field) => field.policyMode === "role").length,
      privateFields: fields.filter((field) => field.visibility === "private").length,
      legacyFields: fields.filter((field) => field.policyMode !== "role").length
    }
    const actionStats = {
      importMembers: tables.filter((table) => table.importPolicy === "members").length,
      importManagers: tables.filter((table) => table.importPolicy === "managers").length,
      importDisabled: tables.filter((table) => table.importPolicy === "disabled").length,
      exportMembers: tables.filter((table) => table.exportPolicy === "members").length,
      exportManagers: tables.filter((table) => table.exportPolicy === "managers").length,
      exportDisabled: tables.filter((table) => table.exportPolicy === "disabled").length,
      downloadMembers: tables.filter((table) => table.downloadPolicy === "members").length,
      downloadManagers: tables.filter((table) => table.downloadPolicy === "managers").length,
      downloadDisabled: tables.filter((table) => table.downloadPolicy === "disabled").length,
      deleteMembers: tables.filter((table) => table.deletePolicy === "members").length,
      deleteManagers: tables.filter((table) => table.deletePolicy === "managers").length,
      deleteDisabled: tables.filter((table) => table.deletePolicy === "disabled").length,
      copyMembers: tables.filter((table) => table.copyPolicy === "members").length,
      copyManagers: tables.filter((table) => table.copyPolicy === "managers").length,
      copyDisabled: tables.filter((table) => table.copyPolicy === "disabled").length,
      automationManagers: tables.filter((table) => table.automationPolicy === "managers").length,
      automationDisabled: tables.filter((table) => table.automationPolicy === "disabled").length,
      shareEnabled: tables.filter((table) => table.sharePolicy !== "disabled").length,
      shareDisabled: tables.filter((table) => table.sharePolicy === "disabled").length
    }
    const risks: GovernanceRisk[] = []
    const addRisk = (risk: GovernanceRisk) => risks.push(risk)
    if (!ownerIntegrity.consistent) {
      const ownerRoleText = ownerIntegrity.ownerRoleLabels.length ? ownerIntegrity.ownerRoleLabels.join("、") : "无"
      addRisk({
        id: "owner-integrity",
        level: "high",
        title: "所有者结构不一致",
        detail: `ownerId 指向 ${ownerIntegrity.ownerIdMemberLabel}，其成员角色为 ${ownerIntegrity.ownerIdMemberRole ? workspaceRoleLabel(ownerIntegrity.ownerIdMemberRole) : "无成员"}；当前 owner 角色成员：${ownerRoleText}。请用所有者转移流程修正。`,
        section: "members",
        actionLabel: "检查所有者"
      })
    }
    if (roleCounts.owner !== 1) {
      addRisk({ id: "owner-count", level: "high", title: "所有者数量异常", detail: `当前检测到 ${roleCounts.owner} 名所有者，工作区应保持唯一最高负责人。`, section: "members", actionLabel: "查看成员" })
    }
    if (roleCounts.admin > 2) {
      addRisk({ id: "admin-count", level: "medium", title: "管理员人数偏多", detail: `当前有 ${roleCounts.admin} 名管理员，建议只保留真实负责治理的人。`, section: "members", actionLabel: "收口成员" })
    }
    if (overview.invitations.length > 0) {
      addRisk({ id: "pending-invitations", level: "medium", title: "存在待接受邀请", detail: `${overview.invitations.length} 个邀请仍处于待接受状态，长期未接受的邀请应取消。`, section: "members", actionLabel: "处理邀请" })
    }
    if (actionStats.importMembers > 0) {
      addRisk({ id: "import-members", level: "high", title: "成员级导入仍开启", detail: `${actionStats.importMembers} 张表允许具备编辑权限的成员批量导入，敏感表建议限制为管理者或关闭。`, section: "resources", resourcePane: "actions", actionLabel: "检查导入" })
    }
    if (actionStats.exportMembers > 0) {
      addRisk({ id: "export-members", level: "high", title: "成员级导出仍开启", detail: `${actionStats.exportMembers} 张表允许成员按权限导出，敏感数据上线前应逐表确认。`, section: "resources", resourcePane: "actions", actionLabel: "检查导出" })
    }
    if (actionStats.downloadMembers > 0) {
      addRisk({ id: "download-members", level: "medium", title: "成员级附件下载仍开启", detail: `${actionStats.downloadMembers} 张表允许可见成员下载附件，含合同、报价等敏感文件的表建议限制为管理者。`, section: "resources", resourcePane: "actions", actionLabel: "检查附件" })
    }
    if (actionStats.deleteMembers > 0) {
      addRisk({ id: "delete-members", level: "high", title: "成员级删除仍开启", detail: `${actionStats.deleteMembers} 张表允许具备删除动作的成员删除记录，生产敏感表建议限制为管理者或关闭。`, section: "resources", resourcePane: "actions", actionLabel: "检查删除" })
    }
    if (actionStats.copyMembers > 0) {
      addRisk({ id: "copy-members", level: "medium", title: "成员级复制仍开启", detail: `${actionStats.copyMembers} 张表允许编辑者复制视图，敏感流程视图建议限制为管理者。`, section: "resources", resourcePane: "actions", actionLabel: "检查复制" })
    }
    if (actionStats.shareEnabled > 0) {
      addRisk({ id: "share-enabled", level: "medium", title: "公开分享能力可用", detail: `${actionStats.shareEnabled} 张表允许管理者创建公开表单或分享入口。`, section: "resources", resourcePane: "actions", actionLabel: "检查分享" })
    }
    if (resourceStats.dashboardMembers > 0) {
      addRisk({ id: "dashboard-members", level: "low", title: "仪表盘对应用成员开放", detail: `${resourceStats.dashboardMembers} 个应用仪表盘对应用成员可见，确认其中没有敏感聚合。`, section: "resources", resourcePane: "apps", actionLabel: "检查仪表盘" })
    }
    if (resourceStats.pageCopyManagers > 0) {
      addRisk({ id: "app-page-copy", level: "low", title: "应用页面复制可用", detail: `${resourceStats.pageCopyManagers} 个应用允许管理者复制页面，敏感业务入口上线前应确认是否需要关闭。`, section: "resources", resourcePane: "apps", actionLabel: "检查页面复制" })
    }
    if (resourceStats.tablesWorkspace > 0) {
      addRisk({ id: "workspace-tables", level: "low", title: "存在工作区可见表", detail: `${resourceStats.tablesWorkspace} 张表对工作区成员开放入口，适合公共数据，不适合敏感台账。`, section: "resources", resourcePane: "tables", actionLabel: "检查表可见性" })
    }
    if (dataStats.recordAll > 0) {
      addRisk({ id: "record-all", level: "medium", title: "存在全量记录范围", detail: `${dataStats.recordAll} 张表对可读成员开放全部记录，建议为敏感表配置负责人或条件规则。`, section: "resources", resourcePane: "records", actionLabel: "检查记录范围" })
    }
    if (dataStats.legacyFields > 0) {
      addRisk({ id: "legacy-fields", level: "low", title: "字段仍使用旧可见性模式", detail: `${dataStats.legacyFields} 个字段尚未配置角色矩阵，后续可逐步收口字段查看/编辑/管理角色。`, section: "resources", resourcePane: "fields", actionLabel: "检查字段矩阵" })
    }
    if ((auditRetention?.expiredCount ?? 0) > 0) {
      addRisk({ id: "audit-retention", level: "medium", title: "存在过期审计记录", detail: `${auditRetention?.expiredCount ?? 0} 条权限审计超过当前留存窗口，可按治理策略清理。`, section: "audit", actionLabel: "查看审计" })
    }
    if ((auditRetention?.totalCount ?? overview.audit.length) === 0) {
      addRisk({ id: "audit-empty", level: "low", title: "暂无权限审计记录", detail: "当前没有可追溯的权限审计记录，上线前建议完成一次授权演练。", section: "audit", actionLabel: "查看审计" })
    }
    const riskOrder: Record<GovernanceRiskLevel, number> = { high: 0, medium: 1, low: 2 }
    risks.sort((a, b) => riskOrder[a.level] - riskOrder[b.level])
    return {
      roleCounts,
      ownerIntegrity,
      resourceStats,
      dataStats,
      actionStats,
      risks,
      riskCounts: {
        high: risks.filter((risk) => risk.level === "high").length,
        medium: risks.filter((risk) => risk.level === "medium").length,
        low: risks.filter((risk) => risk.level === "low").length
      }
    }
  }, [auditRetention?.expiredCount, auditRetention?.totalCount, overview])
  const riskActionMemberOpenCount = governance ? governance.actionStats.deleteMembers + governance.actionStats.importMembers + governance.actionStats.exportMembers + governance.actionStats.downloadMembers + governance.actionStats.copyMembers : 0
  const riskActionDataEgressCount = governance ? governance.actionStats.exportMembers + governance.actionStats.downloadMembers : 0
  const riskActionAutomationShareCount = governance ? governance.actionStats.automationManagers + governance.actionStats.shareEnabled : 0
  const riskActionDisabledCount = governance
    ? governance.actionStats.importDisabled +
      governance.actionStats.exportDisabled +
      governance.actionStats.downloadDisabled +
      governance.actionStats.deleteDisabled +
      governance.actionStats.copyDisabled +
      governance.actionStats.automationDisabled +
      governance.actionStats.shareDisabled
    : 0
  const riskActionTotalSlots = preview ? preview.tables.length * 7 : 0
  const memberAccessProfile = useMemo(() => {
    if (!preview) return null
    const visibleApps = preview.apps.filter((app) => app.visible)
    const hiddenApps = preview.apps.filter((app) => !app.visible)
    const visibleTables = preview.tables.filter((table) => table.visible)
    const hiddenTables = preview.tables.filter((table) => !table.visible)
    const restrictedTables = visibleTables.filter((table) => table.records.visible < table.records.total || table.fields.visible < table.fields.total || table.views.visible < table.views.total)
    const riskTables = visibleTables.filter((table) => table.actions.some((action) => riskActions.includes(action as (typeof riskActions)[number])))
    const manageableTables = visibleTables.filter((table) => table.actions.includes("manage"))
    const privateVisibleApps = visibleApps.filter((app) => app.visibility === "private")
    const privateVisibleTables = visibleTables.filter((table) => table.visibility === "private")
    return {
      visibleApps,
      hiddenApps,
      visibleTables,
      hiddenTables,
      restrictedTables,
      riskTables,
      manageableTables,
      privateVisibleApps,
      privateVisibleTables
    }
  }, [preview])

  function buildAuditQuery(filters = auditFilters, format?: "csv") {
    const params = new URLSearchParams()
    params.set("limit", format === "csv" ? "200" : "100")
    if (filters.action) params.set("action", filters.action)
    if (filters.actorId) params.set("actorId", filters.actorId)
    if (filters.tableId) params.set("tableId", filters.tableId)
    if (filters.resourceType) params.set("resourceType", filters.resourceType)
    if (filters.resourceId.trim()) params.set("resourceId", filters.resourceId.trim())
    if (filters.q.trim()) params.set("q", filters.q.trim())
    if (format) params.set("format", format)
    return params.toString()
  }

  async function loadAudit(filters = auditFilters) {
    setAuditLoading(true)
    setError("")
    try {
      const result = await apiFetch<PermissionAuditResponse>(`/api/workspaces/${workspaceId}/permissions/audit?${buildAuditQuery(filters)}`)
      setAuditItems(result.items)
      setAuditActions(result.actions)
      setAuditResourceTypes(result.resourceTypes)
    } catch (err) {
      setError(formatError(err))
    } finally {
      setAuditLoading(false)
    }
  }

  async function loadAuditRetention() {
    try {
      const retentionDays = Number(retentionDaysInput)
      const query = Number.isFinite(retentionDays) && retentionDays > 0 ? `?retentionDays=${encodeURIComponent(String(retentionDays))}` : ""
      const result = await apiFetch<{ retention: PermissionAuditRetention }>(`/api/workspaces/${workspaceId}/permissions/audit/retention${query}`)
      setAuditRetention(result.retention)
      setRetentionDaysInput(String(result.retention.retentionDays))
    } catch (err) {
      setError(formatError(err))
    }
  }

  async function pruneAuditRetention() {
    if (!auditRetention) return
    const retentionDays = Number(retentionDaysInput)
    if (!Number.isFinite(retentionDays)) {
      setError("请输入有效的审计保留天数。")
      return
    }
    if (retentionDays < auditRetention.minRetentionDays || retentionDays > auditRetention.maxRetentionDays) {
      setError(`审计保留天数需在 ${auditRetention.minRetentionDays} 到 ${auditRetention.maxRetentionDays} 天之间。`)
      return
    }
    const confirmed = window.confirm(`确认永久清理 ${retentionDays} 天前的权限审计记录？该操作会写入新的审计记录。`)
    if (!confirmed) return
    setSavingKey("audit-retention")
    setError("")
    setNotice("")
    try {
      const result = await apiFetch<{ retention: PermissionAuditRetention; deletedCount: number }>(`/api/workspaces/${workspaceId}/permissions/audit/retention`, {
        method: "POST",
        body: JSON.stringify({ retentionDays, confirm: true })
      })
      setAuditRetention(result.retention)
      setRetentionDaysInput(String(result.retention.retentionDays))
      await loadAudit(auditFilters)
      setNotice(`已清理 ${result.deletedCount} 条过期权限审计记录。`)
    } catch (err) {
      setError(formatError(err))
    } finally {
      setSavingKey("")
    }
  }

  function applyAuditFilters(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    syncAuditFiltersToUrl(auditFilters)
    void loadAudit(auditFilters)
  }

  function resetAuditFilters() {
    const next = { ...emptyAuditFilters }
    setAuditFilters(next)
    syncAuditFiltersToUrl(next)
    if (overview) setAuditItems(overview.audit)
  }

  function clearAuditFilter(key: AuditFilterKey) {
    const next = clearAuditFilterValue(auditFilters, key)
    setAuditFilters(next)
    syncAuditFiltersToUrl(next)
    void loadAudit(next)
    if (!hasAuditFilters(next) && overview) setAuditItems(overview.audit)
  }

  async function rollbackPermissionAudit(activity: PermissionAuditItem) {
    if (!selectedUserId || !canRollbackAudit(activity)) return
    const confirmed = window.confirm("确认按这条审计记录回滚对应的权限设置？")
    if (!confirmed) return
    setSavingKey(`audit-rollback-${activity.id}`)
    setError("")
    setNotice("")
    setImpact(null)
    try {
      await apiFetch(`/api/workspaces/${workspaceId}/permissions/audit/${activity.id}/rollback`, { method: "POST" })
      await load(selectedUserId)
      await loadAudit(auditFilters)
      setNotice("已按审计记录回滚权限配置，当前预览和审计列表已刷新。")
    } catch (err) {
      setError(formatError(err))
    } finally {
      setSavingKey("")
    }
  }

  async function mutatePermissions(key: string, task: () => Promise<void | false>, refreshUserId = selectedUserId) {
    if (!refreshUserId) return
    setSavingKey(key)
    setError("")
    setNotice("")
    setImpact(null)
    try {
      const changed = await task()
      if (changed === false) return
      await load(refreshUserId)
      setNotice("权限已更新，当前预览已刷新。")
    } catch (err) {
      setError(formatError(err))
    } finally {
      setSavingKey("")
    }
  }

  function permissionTemplatePayload(dryRun: boolean) {
    const payload: Record<string, unknown> = { userId: selectedUserId, templateId, dryRun }
    if (selectedTemplate.scope === "app") payload.appId = selectedTemplateAppId
    if (selectedTemplate.scope === "table") payload.tableId = selectedTemplateTableId
    return payload
  }

  async function requestPermissionTemplatePlan(dryRun: boolean) {
    return apiFetch<{ plan: PermissionTemplatePlan }>(`/api/workspaces/${workspaceId}/permissions/templates`, {
      method: "POST",
      body: JSON.stringify(permissionTemplatePayload(dryRun))
    })
  }

  function previewPermissionTemplatePlan() {
    if (!selectedUserId || !selectedTemplateTargetReady) return
    setSavingKey("permission-template-preview")
    setError("")
    setNotice("")
    setImpact(null)
    requestPermissionTemplatePlan(true)
      .then((result) => setTemplatePlan(result.plan))
      .catch((err) => setError(formatError(err)))
      .finally(() => setSavingKey(""))
  }

  function applyPermissionTemplatePlan() {
    if (!selectedUserId || !selectedTemplateTargetReady) return
    void mutatePermissions("permission-template-apply", async () => {
      const previewResult = await requestPermissionTemplatePlan(true)
      setTemplatePlan(previewResult.plan)
      if (!window.confirm(permissionTemplateConfirmMessage(previewResult.plan))) return false
      await requestPermissionTemplatePlan(false)
    })
  }

  function updateWorkspaceRole(role: string) {
    if (!selectedMember) return
    updateWorkspaceMemberRole(selectedMember, role, selectedMember.userId)
  }

  function updateWorkspaceMemberRole(member: PermissionOverview["members"][number], role: string, refreshUserId = member.userId) {
    if (!member.user.email || role === member.role || member.role === "owner") return
    void mutatePermissions(`workspace-role-${member.userId}`, async () => {
      const roleImpact = await apiFetch<WorkspaceRoleImpact>(`/api/workspaces/${workspaceId}/permissions/impact`, {
        method: "POST",
        body: JSON.stringify({ type: "workspaceRoleChange", workspaceRole: { userId: member.userId, role } })
      })
      if (!window.confirm(roleImpactConfirmMessage(roleImpact))) return false
      await apiFetch(`/api/workspaces/${workspaceId}/members`, {
        method: "POST",
        body: JSON.stringify({ email: member.user.email, role })
      })
    }, refreshUserId)
  }

  function transferWorkspaceOwner(member: PermissionOverview["members"][number]) {
    if (!canTransferOwnership || member.userId === overview?.workspace.ownerId) return
    const label = member.user.name || member.user.email
    const currentLabel = currentMember?.user.name || currentMember?.user.email || "当前所有者"
    const message = [
      `将工作区所有者转移给“${label}”？`,
      `${label} 将成为唯一所有者，拥有删除工作区和最高治理权限。`,
      `${currentLabel} 会降为管理员，仍可管理成员、资源和审计。`,
      "该操作会写入权限审计。"
    ].join("\n")
    if (!window.confirm(message)) return
    void mutatePermissions(`workspace-owner-${member.userId}`, async () => {
      await apiFetch(`/api/workspaces/${workspaceId}/members`, {
        method: "PATCH",
        body: JSON.stringify({ userId: member.userId })
      })
      setNotice(`已将工作区所有者转移给 ${label}。`)
    }, member.userId)
  }

  async function inviteWorkspaceMember(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const email = inviteEmail.trim()
    if (!email || !canEditPermissions) return
    setSavingKey("workspace-invite")
    setError("")
    setNotice("")
    setImpact(null)
    try {
      const result = await apiFetch<{ member?: PermissionOverview["members"][number]; invitation?: PermissionOverview["invitations"][number] }>(`/api/workspaces/${workspaceId}/members`, {
        method: "POST",
        body: JSON.stringify({ email, role: inviteRole })
      })
      setInviteEmail("")
      await load(selectedUserId)
      if (result.invitation) {
        setNotice(`已邀请 ${result.invitation.email}，对方用该邮箱注册后会自动加入工作区。`)
      } else if (result.member) {
        setNotice(`已将 ${result.member.user.email} 设置为${workspaceRoleLabel(result.member.role)}。`)
      } else {
        setNotice("成员授权已更新。")
      }
    } catch (err) {
      setError(formatError(err))
    } finally {
      setSavingKey("")
    }
  }

  async function cancelWorkspaceInvitation(invitation: PermissionOverview["invitations"][number]) {
    if (!canEditPermissions) return
    if (!window.confirm(`取消 ${invitation.email} 的工作区邀请？`)) return
    setInvitationSavingId(invitation.id)
    setError("")
    setNotice("")
    setImpact(null)
    try {
      await apiFetch(`/api/workspaces/${workspaceId}/members`, {
        method: "DELETE",
        body: JSON.stringify({ invitationId: invitation.id })
      })
      await load(selectedUserId)
      setNotice(`已取消 ${invitation.email} 的工作区邀请。`)
    } catch (err) {
      setError(formatError(err))
    } finally {
      setInvitationSavingId("")
    }
  }

  async function removeWorkspaceMember(member: PermissionOverview["members"][number]) {
    if (!canEditPermissions || member.role === "owner") return
    const label = member.user.name || member.user.email
    setMemberSavingId(member.userId)
    setError("")
    setNotice("")
    setImpact(null)
    try {
      const removalImpact = await apiFetch<MemberRemovalImpact>(`/api/workspaces/${workspaceId}/permissions/impact`, {
        method: "POST",
        body: JSON.stringify({ type: "memberRemoval", member: { userId: member.userId } })
      })
      const appSamples = removalImpact.before.appMembers.slice(0, 3).map((item) => `${item.appName}（${memberRoleLabel(item.role)}）`)
      const tableSamples = removalImpact.before.tableMembers.slice(0, 3).map((item) => `${item.baseName}/${item.tableName}（${memberRoleLabel(item.role)}）`)
      const message = [
        `移除工作区成员“${label}”？`,
        `工作区角色：${workspaceRoleLabel(removalImpact.before.workspaceRole)}。`,
        `将清理 ${removalImpact.delta.appMembersRemoved} 个应用授权、${removalImpact.delta.tableMembersRemoved} 个数据表授权。`,
        appSamples.length ? `应用：${appSamples.join("、")}${removalImpact.delta.appMembersRemoved > appSamples.length ? " 等" : ""}` : "",
        tableSamples.length ? `数据表：${tableSamples.join("、")}${removalImpact.delta.tableMembersRemoved > tableSamples.length ? " 等" : ""}` : "",
        removalImpact.rollback?.supported ? "该操作会写入权限审计，可从审计治理中回滚恢复这些授权。" : ""
      ]
        .filter(Boolean)
        .join("\n")
      if (!window.confirm(message)) return
      await apiFetch(`/api/workspaces/${workspaceId}/members`, {
        method: "DELETE",
        body: JSON.stringify({ userId: member.userId })
      })
      if (selectedUserId === member.userId) {
        switchPermissionUser("", "replace")
      } else {
        await load(selectedUserId)
      }
      setNotice(`已移除 ${label}，相关 App/Table 授权已清理。`)
    } catch (err) {
      setError(formatError(err))
    } finally {
      setMemberSavingId("")
    }
  }

  function updateAppVisibility(appId: string, visibility: string) {
    void mutatePermissions(`app-visibility-${appId}`, async () => {
      if (!(await confirmAppAccessImpact(appId, { visibility }))) return false
      await apiFetch(`/api/apps/${appId}/access`, {
        method: "PATCH",
        body: JSON.stringify({ visibility })
      })
    })
  }

  function updateAppDashboardPolicy(appId: string, dashboardPolicy: string) {
    void mutatePermissions(`app-dashboard-${appId}`, async () => {
      if (!(await confirmAppAccessImpact(appId, { dashboardPolicy }))) return false
      await apiFetch(`/api/apps/${appId}/access`, {
        method: "PATCH",
        body: JSON.stringify({ dashboardPolicy })
      })
    })
  }

  function updateAppPageCopyPolicy(appId: string, pageCopyPolicy: string) {
    void mutatePermissions(`app-page-copy-${appId}`, async () => {
      if (!(await confirmAppAccessImpact(appId, { pageCopyPolicy }))) return false
      await apiFetch(`/api/apps/${appId}/access`, {
        method: "PATCH",
        body: JSON.stringify({ pageCopyPolicy })
      })
    })
  }

  function updateAppRole(appId: string, role: string) {
    if (!selectedEmail) return
    void mutatePermissions(`app-role-${appId}`, async () => {
      if (!(await confirmAppMemberImpact(appId, role))) return false
      await apiFetch(`/api/apps/${appId}/members`, {
        method: role === "none" ? "DELETE" : "POST",
        body: JSON.stringify(role === "none" ? { email: selectedEmail } : { email: selectedEmail, role })
      })
    })
  }

  function updateTableVisibility(tableId: string, visibility: string) {
    void mutatePermissions(`table-visibility-${tableId}`, async () => {
      if (!(await confirmTableAccessImpact(tableId, { visibility }))) return false
      await apiFetch(`/api/tables/${tableId}/access`, {
        method: "PATCH",
        body: JSON.stringify({ visibility })
      })
    })
  }

  function updateTableRole(tableId: string, role: string) {
    if (!selectedEmail) return
    void mutatePermissions(`table-role-${tableId}`, async () => {
      if (!(await confirmTableMemberImpact(tableId, role))) return false
      await apiFetch(`/api/tables/${tableId}/members`, {
        method: role === "none" ? "DELETE" : "POST",
        body: JSON.stringify(role === "none" ? { email: selectedEmail } : { email: selectedEmail, role })
      })
    })
  }

  function updateRecordScope(table: PermissionOverview["preview"]["tables"][number], recordScope: string) {
    const nextOwnerFieldId = recordScope === "ownerField" ? table.recordOwnerFieldId ?? table.fields.userOptions[0]?.id ?? "" : null
    if (recordScope === "ownerField" && !nextOwnerFieldId) {
      setError("按用户字段分配记录范围前，需要先在表里创建用户字段。")
      return
    }
    const firstField = table.fields.items.find((field) => field.visible || !field.isPrimary) ?? table.fields.items[0]
    if (recordScope === "filter" && !firstField) {
      setError("按条件规则限制记录前，需要先创建字段。")
      return
    }
    const tableAccess = {
      recordScope,
      recordOwnerFieldId: nextOwnerFieldId,
      recordRule: recordScope === "filter" ? table.recordRule ?? { operator: "and", conditions: [{ fieldId: firstField.id, operator: "isNotEmpty" }] } : null
    }
    void mutatePermissions(`record-scope-${table.id}`, async () => {
      if (!(await confirmTableAccessImpact(table.id, tableAccess))) return false
      await apiFetch(`/api/tables/${table.id}/access`, {
        method: "PATCH",
        body: JSON.stringify(tableAccess)
      })
    })
  }

  function saveRecordFilter(event: FormEvent<HTMLFormElement>, table: PermissionOverview["preview"]["tables"][number]) {
    event.preventDefault()
    const submitter = (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null
    const form = new FormData(event.currentTarget)
    const intent = submitter?.value ?? "save"
    const useAdvancedRule = intent === "advanced-preview" || intent === "advanced-save"
    let recordRule: RecordFilterRule
    if (useAdvancedRule) {
      const rawRule = String(form.get("advancedRecordRule") ?? "").trim()
      try {
        recordRule = JSON.parse(rawRule) as RecordFilterRule
      } catch {
        setError("高级规则 JSON 格式不正确。")
        return
      }
    } else {
      const operatorMode = String(form.get("operatorMode") ?? "and") === "or" ? "or" : "and"
      const enabled = new Set(form.getAll("conditionEnabled").map((value) => String(value)))
      const conditions = []
      for (let index = 0; index < maxRecordRuleConditions; index += 1) {
        if (!enabled.has(String(index))) continue
        const fieldId = String(form.get(`fieldId-${index}`) ?? "")
        const operator = String(form.get(`operator-${index}`) ?? "equals")
        const rawValue = String(form.get(`value-${index}`) ?? "")
        if (!fieldId) {
          setError(`${recordRuleConditionLabel(index)} 需要选择字段。`)
          return
        }
        if (operator !== "isEmpty" && operator !== "isNotEmpty" && rawValue.trim() === "") {
          setError(`${recordRuleConditionLabel(index)} 需要填写匹配值。`)
          return
        }
        conditions.push({ fieldId, operator, value: operator === "isEmpty" || operator === "isNotEmpty" ? undefined : rawValue })
      }
      recordRule = { operator: operatorMode, conditions }
    }
    if (recordRuleConditions(recordRule).length === 0) {
      setError("至少需要启用一条记录条件。")
      return
    }
    const tableAccess = {
      recordScope: "filter",
      recordOwnerFieldId: null,
      recordRule,
      recordRoleRules: table.recordRoleRules ?? {}
    }
    if (intent === "preview" || intent === "advanced-preview") {
      void previewTableAccessImpact(table.id, tableAccess)
      return
    }
    void mutatePermissions(`record-filter-${table.id}`, async () => {
      if (!(await confirmTableAccessImpact(table.id, tableAccess))) return false
      await apiFetch(`/api/tables/${table.id}/access`, {
        method: "PATCH",
        body: JSON.stringify(tableAccess)
      })
    })
  }

  function previewTableAccessImpact(tableId: string, tableAccess: Record<string, unknown>) {
    if (!selectedUserId) return
    setSavingKey(`impact-${tableId}`)
    setError("")
    setNotice("")
    setImpact(null)
    apiFetch<TablePermissionImpact>(`/api/workspaces/${workspaceId}/permissions/impact`, {
      method: "POST",
      body: JSON.stringify({ type: "tableAccess", table: { userId: selectedUserId, tableId, tableAccess } })
    })
      .then((result) => setImpact(result))
      .catch((err) => setError(formatError(err)))
      .finally(() => setSavingKey(""))
  }

  async function confirmAppAccessImpact(appId: string, appAccess: Record<string, unknown>) {
    if (!selectedUserId) return false
    const result = await apiFetch<AppPermissionImpact>(`/api/workspaces/${workspaceId}/permissions/impact`, {
      method: "POST",
      body: JSON.stringify({ type: "appAccess", app: { userId: selectedUserId, appId, appAccess } })
    })
    setImpact(result)
    return window.confirm(appImpactConfirmMessage(result))
  }

  async function confirmAppMemberImpact(appId: string, role: string) {
    if (!selectedUserId) return false
    const result = await apiFetch<AppPermissionImpact>(`/api/workspaces/${workspaceId}/permissions/impact`, {
      method: "POST",
      body: JSON.stringify({ type: "appMember", appMember: { userId: selectedUserId, appId, role } })
    })
    setImpact(result)
    return window.confirm(appImpactConfirmMessage(result))
  }

  async function confirmTableAccessImpact(tableId: string, tableAccess: Record<string, unknown>) {
    if (!selectedUserId) return false
    const result = await apiFetch<TablePermissionImpact>(`/api/workspaces/${workspaceId}/permissions/impact`, {
      method: "POST",
      body: JSON.stringify({ type: "tableAccess", table: { userId: selectedUserId, tableId, tableAccess } })
    })
    setImpact(result)
    return window.confirm(tableImpactConfirmMessage(result))
  }

  async function confirmTableMemberImpact(tableId: string, role: string) {
    if (!selectedUserId) return false
    const result = await apiFetch<TablePermissionImpact>(`/api/workspaces/${workspaceId}/permissions/impact`, {
      method: "POST",
      body: JSON.stringify({ type: "tableMember", tableMember: { userId: selectedUserId, tableId, role } })
    })
    setImpact(result)
    return window.confirm(tableImpactConfirmMessage(result))
  }

  async function confirmFieldAccessImpact(tableId: string, fieldId: string, fieldAccess: Record<string, unknown>) {
    if (!selectedUserId) return false
    const result = await apiFetch<TablePermissionImpact>(`/api/workspaces/${workspaceId}/permissions/impact`, {
      method: "POST",
      body: JSON.stringify({ type: "fieldAccess", field: { userId: selectedUserId, tableId, fieldId, fieldAccess } })
    })
    setImpact(result)
    return window.confirm(tableImpactConfirmMessage(result))
  }

  async function confirmViewAccessImpact(tableId: string, viewId: string, visibility: string) {
    if (!selectedUserId) return false
    const result = await apiFetch<TablePermissionImpact>(`/api/workspaces/${workspaceId}/permissions/impact`, {
      method: "POST",
      body: JSON.stringify({ type: "viewAccess", view: { userId: selectedUserId, tableId, viewId, visibility } })
    })
    setImpact(result)
    return window.confirm(tableImpactConfirmMessage(result))
  }

  function updateRecordOwnerField(table: PermissionOverview["preview"]["tables"][number], recordOwnerFieldId: string) {
    void mutatePermissions(`record-owner-${table.id}`, async () => {
      if (!(await confirmTableAccessImpact(table.id, { recordScope: "ownerField", recordOwnerFieldId }))) return false
      await apiFetch(`/api/tables/${table.id}/access`, {
        method: "PATCH",
        body: JSON.stringify({ recordScope: "ownerField", recordOwnerFieldId })
      })
    })
  }

  function defaultRoleRecordRule(table: PermissionOverview["preview"]["tables"][number], recordScope: string): RecordRoleRule {
    const firstField = table.fields.items.find((field) => field.visible || !field.isPrimary) ?? table.fields.items[0]
    return {
      recordScope,
      recordOwnerFieldId: recordScope === "ownerField" ? table.recordOwnerFieldId ?? table.fields.userOptions[0]?.id ?? null : null,
      recordRule:
        recordScope === "filter"
          ? table.recordRule && table.recordRule.conditions?.length
            ? table.recordRule
            : { operator: "and", conditions: firstField ? [{ fieldId: firstField.id, operator: "isNotEmpty" }] : [] }
          : {}
    }
  }

  function updateRecordRoleRule(table: PermissionOverview["preview"]["tables"][number], role: string, patch: RecordRoleRule | null) {
    const nextRules = { ...(table.recordRoleRules ?? {}) }
    if (patch) nextRules[role] = patch
    else delete nextRules[role]
    void mutatePermissions(`record-role-rule-${table.id}-${role}`, async () => {
      if (!(await confirmTableAccessImpact(table.id, { recordRoleRules: nextRules }))) return false
      await apiFetch(`/api/tables/${table.id}/access`, {
        method: "PATCH",
        body: JSON.stringify({ recordRoleRules: nextRules })
      })
    })
  }

  function updateRecordRoleScope(table: PermissionOverview["preview"]["tables"][number], role: string, recordScope: string) {
    if (!recordScope) {
      updateRecordRoleRule(table, role, null)
      return
    }
    if (recordScope === "ownerField" && table.fields.userOptions.length === 0) {
      setError("按用户字段分配记录范围前，需要先在表里创建用户字段。")
      return
    }
    updateRecordRoleRule(table, role, defaultRoleRecordRule(table, recordScope))
  }

  function updateRecordRoleOwnerField(table: PermissionOverview["preview"]["tables"][number], role: string, recordOwnerFieldId: string) {
    const currentRule = table.recordRoleRules?.[role] ?? defaultRoleRecordRule(table, "ownerField")
    updateRecordRoleRule(table, role, { ...currentRule, recordScope: "ownerField", recordOwnerFieldId })
  }

  function updateExportPolicy(tableId: string, exportPolicy: string) {
    void mutatePermissions(`export-policy-${tableId}`, async () => {
      if (!(await confirmTableAccessImpact(tableId, { exportPolicy }))) return false
      await apiFetch(`/api/tables/${tableId}/access`, {
        method: "PATCH",
        body: JSON.stringify({ exportPolicy })
      })
    })
  }

  function updateImportPolicy(tableId: string, importPolicy: string) {
    void mutatePermissions(`import-policy-${tableId}`, async () => {
      if (!(await confirmTableAccessImpact(tableId, { importPolicy }))) return false
      await apiFetch(`/api/tables/${tableId}/access`, {
        method: "PATCH",
        body: JSON.stringify({ importPolicy })
      })
    })
  }

  function updateDownloadPolicy(tableId: string, downloadPolicy: string) {
    void mutatePermissions(`download-policy-${tableId}`, async () => {
      if (!(await confirmTableAccessImpact(tableId, { downloadPolicy }))) return false
      await apiFetch(`/api/tables/${tableId}/access`, {
        method: "PATCH",
        body: JSON.stringify({ downloadPolicy })
      })
    })
  }

  function updateDeletePolicy(tableId: string, deletePolicy: string) {
    void mutatePermissions(`delete-policy-${tableId}`, async () => {
      if (!(await confirmTableAccessImpact(tableId, { deletePolicy }))) return false
      await apiFetch(`/api/tables/${tableId}/access`, {
        method: "PATCH",
        body: JSON.stringify({ deletePolicy })
      })
    })
  }

  function updateCopyPolicy(tableId: string, copyPolicy: string) {
    void mutatePermissions(`copy-policy-${tableId}`, async () => {
      if (!(await confirmTableAccessImpact(tableId, { copyPolicy }))) return false
      await apiFetch(`/api/tables/${tableId}/access`, {
        method: "PATCH",
        body: JSON.stringify({ copyPolicy })
      })
    })
  }

  function updateAutomationPolicy(tableId: string, automationPolicy: string) {
    void mutatePermissions(`automation-policy-${tableId}`, async () => {
      if (!(await confirmTableAccessImpact(tableId, { automationPolicy }))) return false
      await apiFetch(`/api/tables/${tableId}/access`, {
        method: "PATCH",
        body: JSON.stringify({ automationPolicy })
      })
    })
  }

  function updateSharePolicy(tableId: string, sharePolicy: string) {
    void mutatePermissions(`share-policy-${tableId}`, async () => {
      if (!(await confirmTableAccessImpact(tableId, { sharePolicy }))) return false
      await apiFetch(`/api/tables/${tableId}/access`, {
        method: "PATCH",
        body: JSON.stringify({ sharePolicy })
      })
    })
  }

  function updateViewVisibilityWithImpact(tableId: string, viewId: string, visibility: string) {
    void mutatePermissions(`view-visibility-${viewId}`, async () => {
      if (!(await confirmViewAccessImpact(tableId, viewId, visibility))) return false
      await apiFetch(`/api/views/${viewId}`, {
        method: "PATCH",
        body: JSON.stringify({ visibility })
      })
    })
  }

  function updateFieldVisibility(tableId: string, fieldId: string, visibility: string) {
    void mutatePermissions(`field-visibility-${fieldId}`, async () => {
      if (!(await confirmFieldAccessImpact(tableId, fieldId, { visibility, readRoles: null }))) return false
      await apiFetch(`/api/fields/${fieldId}`, {
        method: "PATCH",
        body: JSON.stringify({ visibility, readRoles: null })
      })
    })
  }

  function fieldSupportsRequired(field: PermissionPreviewField) {
    return field.type !== "lookup" && field.type !== "rollup" && field.type !== "formula"
  }

  function updateFieldRequired(table: PermissionPreviewTable, field: PermissionPreviewField, isRequired: boolean) {
    void mutatePermissions(`field-required-${field.id}`, async () => {
      if (!(await confirmFieldAccessImpact(table.id, field.id, { isRequired }))) return false
      await apiFetch(`/api/fields/${field.id}`, {
        method: "PATCH",
        body: JSON.stringify({ isRequired })
      })
    })
  }

  function updateFieldSafeSettings(event: FormEvent<HTMLFormElement>, field: PermissionPreviewField) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const name = String(form.get("fieldName") ?? "").trim()
    const sortOrder = Number(form.get("sortOrder"))
    if (!name) {
      setError("字段名不能为空。")
      return
    }
    if (!Number.isInteger(sortOrder)) {
      setError("字段排序需要填写整数。")
      return
    }
    const patch: { name?: string; sortOrder?: number } = {}
    if (name !== field.name) patch.name = name
    if (sortOrder !== field.sortOrder) patch.sortOrder = sortOrder
    if (patch.name === undefined && patch.sortOrder === undefined) return
    void mutatePermissions(`field-structure-${field.id}`, async () => {
      await apiFetch(`/api/fields/${field.id}`, {
        method: "PATCH",
        body: JSON.stringify(patch)
      })
    })
  }

  function updateFieldSelectOptions(event: FormEvent<HTMLFormElement>, field: PermissionPreviewField) {
    event.preventDefault()
    if (!fieldSupportsOptionManagement(field)) return
    const form = new FormData(event.currentTarget)
    const rawOptions = String(form.get("selectOptions") ?? "")
    const nextOptions = buildSelectFieldOptions(field, rawOptions)
    if (nextOptions.length === 0) {
      setError("单选/多选字段至少需要保留一个选项。")
      return
    }
    const removedOptions = removedSelectFieldOptions(field, nextOptions)
    void mutatePermissions(`field-options-${field.id}`, async () => {
      if (
        removedOptions.length > 0 &&
        !window.confirm(`确认移除 ${removedOptions.map((option) => `“${option.label}”`).join("、")}？已有记录值不会被删除，但旧值可能显示为原选项 ID。`)
      ) {
        return false
      }
      await apiFetch(`/api/fields/${field.id}`, {
        method: "PATCH",
        body: JSON.stringify({ config: { options: nextOptions } })
      })
    })
  }

  function defaultFieldRoles(field: PermissionPreviewField, action: "read" | "update" | "manage") {
    if (action === "read") return field.visibility === "private" ? ["manager"] : ["viewer", "editor", "manager"]
    if (action === "update") return field.visibility === "private" ? ["manager"] : ["editor", "manager"]
    return ["manager"]
  }

  function updateFieldActionRoles(table: PermissionPreviewTable, field: PermissionPreviewField, action: "read" | "update" | "manage", role: string, enabled: boolean) {
    if (role === "manager") return
    const key = action === "read" ? "readRoles" : action === "update" ? "updateRoles" : "manageRoles"
    const currentRoles = field[key].length ? field[key] : defaultFieldRoles(field, action)
    const nextRoles = new Set(currentRoles)
    if (enabled) nextRoles.add(role)
    else nextRoles.delete(role)
    nextRoles.add("manager")
    void mutatePermissions(`field-${action}-roles-${field.id}-${role}`, async () => {
      if (!(await confirmFieldAccessImpact(table.id, field.id, { [key]: Array.from(nextRoles) }))) return false
      await apiFetch(`/api/fields/${field.id}`, {
        method: "PATCH",
        body: JSON.stringify({ [key]: Array.from(nextRoles) })
      })
    })
  }

  return (
    <AppShell user={user}>
      <section className="min-h-[calc(100vh-56px)] bg-[#f7f4ef]">
        <div className="mx-auto max-w-7xl px-4 py-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <Link href={`/workspaces/${workspaceId}`} className="mb-2 inline-flex items-center gap-1 text-sm text-moss hover:underline">
                <ArrowLeft size={15} />
                返回工作区
              </Link>
              <h1 className="truncate text-2xl font-semibold text-ink">{overview?.workspace.name ?? "工作区"} 权限中心</h1>
              <p className="mt-1 text-sm text-ink/55">查看成员最终能进入哪里、看到哪些表与字段、可以执行哪些操作。</p>
            </div>
            <Button variant="secondary" icon={<Activity size={16} />} onClick={() => void load(selectedUserId)} disabled={loading}>
              刷新
            </Button>
          </div>

          {error ? <p className="mb-4 rounded-md bg-berry/10 px-3 py-2 text-sm text-berry">{error}</p> : null}
          {notice ? <p className="mb-4 rounded-md bg-moss/10 px-3 py-2 text-sm text-moss">{notice}</p> : null}
          {impact ? (
            <div className="mb-4 rounded-md border border-gold/30 bg-gold/10 px-4 py-3 text-sm text-ink">
              <p className="font-medium">影响预览</p>
              {isAppImpact(impact) ? (
                <>
                  <p className="mt-1 text-ink/65">
                    应用可见性 {impact.before.visible ? "可见" : "不可见"} {"->"} {impact.after.visible ? "可见" : "不可见"}
                    {impact.delta.visibilityChanged ? "，会变化" : "，无变化"}
                  </p>
                  <p className="mt-1 text-xs text-ink/55">
                    仪表盘 {impact.before.actions.includes("dashboard") ? "可进入" : "不可进入"} {"->"} {impact.after.actions.includes("dashboard") ? "可进入" : "不可进入"}
                    ，页面复制 {impact.before.actions.includes("copy") ? "可复制" : "不可复制"} {"->"} {impact.after.actions.includes("copy") ? "可复制" : "不可复制"}
                    ，管理能力 {impact.before.actions.includes("manage") ? "可管理" : "不可管理"} {"->"} {impact.after.actions.includes("manage") ? "可管理" : "不可管理"}
                  </p>
                  {(impact.delta.actionsAdded.length || impact.delta.actionsRemoved.length) ? (
                    <p className="mt-1 text-xs text-ink/50">
                      {impact.delta.actionsAdded.length ? `新增动作：${impact.delta.actionsAdded.map((action) => actionLabels[action] ?? action).join("、")}。 ` : ""}
                      {impact.delta.actionsRemoved.length ? `移除动作：${impact.delta.actionsRemoved.map((action) => actionLabels[action] ?? action).join("、")}。` : ""}
                    </p>
                  ) : null}
                </>
              ) : (
                <>
                  <p className="mt-1 text-ink/65">
                    记录可见数 {impact.before.records.visible}/{impact.before.records.total} {"->"} {impact.after.records.visible}/{impact.after.records.total}
                    {impact.delta.records === 0 ? "，无变化" : `，变化 ${impact.delta.records > 0 ? "+" : ""}${impact.delta.records}`}
                  </p>
                  <p className="mt-1 text-xs text-ink/55">
                    字段可见 {impact.before.fields.visible}/{impact.before.fields.total} {"->"} {impact.after.fields.visible}/{impact.after.fields.total}
                    ，字段可编辑 {impact.before.fields.editable ?? 0} {"->"} {impact.after.fields.editable ?? 0}
                    {impact.delta.editableFields === undefined || impact.delta.editableFields === 0 ? "" : `，变化 ${impact.delta.editableFields > 0 ? "+" : ""}${impact.delta.editableFields}`}
                    ，可维护安全项 {impact.before.fields.manageable ?? 0} {"->"} {impact.after.fields.manageable ?? 0}
                    {impact.delta.manageableFields === undefined || impact.delta.manageableFields === 0 ? "" : `，变化 ${impact.delta.manageableFields > 0 ? "+" : ""}${impact.delta.manageableFields}`}
                  </p>
                  {(impact.delta.actionsAdded.length || impact.delta.actionsRemoved.length || impact.delta.visibilityChanged) ? (
                    <p className="mt-1 text-xs text-ink/50">
                      {impact.delta.visibilityChanged ? "可见性会变化。 " : ""}
                      {impact.delta.actionsAdded.length ? `新增动作：${impact.delta.actionsAdded.map((action) => actionLabels[action] ?? action).join("、")}。 ` : ""}
                      {impact.delta.actionsRemoved.length ? `移除动作：${impact.delta.actionsRemoved.map((action) => actionLabels[action] ?? action).join("、")}。` : ""}
                    </p>
                  ) : null}
                  {impact.delta.requiredChanged ? <p className="mt-1 text-xs text-ink/50">字段必填约束会变化，保存后记录创建和编辑会按新规则校验。</p> : null}
                </>
              )}
            </div>
          ) : null}

          <div className="grid gap-4 xl:grid-cols-[260px_1fr]">
            <aside className="self-start rounded-md border border-line bg-white">
              <div className="border-b border-line px-4 py-3">
                <div className="flex items-center gap-2 font-semibold text-ink">
                  <Shield size={17} className="text-moss" />
                  权限工作台
                </div>
                <p className="mt-1 text-xs text-ink/45">按功能分区管理成员、授权和审计</p>
              </div>
              <nav className="grid gap-1 border-b border-line p-2">
                {[
                  { value: "members" as const, label: "成员与邀请", icon: Users, hint: `${overview?.members.length ?? 0} 人 · ${overview?.invitations.length ?? 0} 个邀请` },
                  { value: "overview" as const, label: "权限总览", icon: Shield, hint: selectedMember ? workspaceRoleLabel(selectedMember.role) : "最终权限" },
                  { value: "resources" as const, label: "资源授权", icon: Table2, hint: `${preview?.apps.length ?? 0} 应用 · ${preview?.tables.length ?? 0} 表` },
                  { value: "governance" as const, label: "治理看板", icon: Gauge, hint: governance ? `${governance.risks.length} 项关注` : "风险态势" },
                  { value: "audit" as const, label: "审计治理", icon: Activity, hint: `${auditItems.length} 条记录` }
                ].map((item) => {
                  const Icon = item.icon
                  const active = activeSection === item.value
                  return (
                    <button
                      key={item.value}
                      type="button"
                      className={`grid grid-cols-[auto_1fr] items-center gap-2 rounded-md px-3 py-2 text-left text-sm transition ${
                        active ? "bg-ink text-white" : "text-ink hover:bg-paper"
                      }`}
                      onClick={() => switchSection(item.value)}
                    >
                      <Icon size={16} className={active ? "text-white" : "text-moss"} />
                      <span className="min-w-0">
                        <span className="block font-medium">{item.label}</span>
                        <span className={`block truncate text-xs ${active ? "text-white/65" : "text-ink/40"}`}>{item.hint}</span>
                      </span>
                    </button>
                  )
                })}
              </nav>
              {activeSection !== "members" && activeSection !== "governance" ? (
                <>
                  <div className="border-b border-line px-4 py-3">
                    <div className="flex items-center gap-2 font-semibold text-ink">
                      <Users size={17} className="text-moss" />
                      当前成员
                    </div>
                    <p className="mt-1 text-xs text-ink/45">选择一个成员查看有效权限</p>
                  </div>
                  <div className="p-3">
                    <Select
                      value={selectedUserId}
                      onChange={(event) => switchPermissionUser(event.target.value)}
                      disabled={loading || !overview}
                    >
                      {(overview?.members ?? []).map((member) => (
                        <option key={member.userId} value={member.userId}>
                          {member.user.name || member.user.email} · {workspaceRoleLabel(member.role)}
                        </option>
                      ))}
                    </Select>
                    <div className="relative mt-2">
                      <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink/35" />
                      <Input className="pl-9" placeholder="筛选成员" value={memberFilter} onChange={(event) => setMemberFilter(event.target.value)} />
                    </div>
                  </div>
                  <div className="max-h-[calc(100vh-260px)] overflow-auto border-t border-line">
                    {filteredMembers.map((member) => {
                      const active = member.userId === selectedUserId
                      return (
                        <button
                          key={member.userId}
                          type="button"
                          className={`grid w-full grid-cols-[1fr_auto] items-center gap-2 border-b border-line px-4 py-3 text-left text-sm last:border-b-0 ${active ? "bg-moss/10" : "bg-white hover:bg-paper"}`}
                          onClick={() => switchPermissionUser(member.userId)}
                        >
                          <span className="min-w-0">
                            <span className="block truncate font-medium text-ink">{member.user.name || member.user.email}</span>
                            <span className="block truncate text-xs text-ink/45">{member.user.email}</span>
                          </span>
                          <span className="rounded border border-line bg-paper px-2 py-1 text-xs text-ink/60">{workspaceRoleLabel(member.role)}</span>
                        </button>
                      )
                    })}
                    {filteredMembers.length === 0 ? <p className="px-4 py-6 text-sm text-ink/45">没有匹配的成员</p> : null}
                  </div>
                </>
              ) : null}
            </aside>

            <div className="min-w-0">
              {loading && !overview ? <p className="rounded-md border border-line bg-white px-4 py-8 text-center text-sm text-ink/55">加载中</p> : null}
              {preview && summary ? (
                <div className="space-y-4">
                  {activeSection === "members" ? (
                    <section className="rounded-md border border-line bg-white">
                      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3">
                        <div className="flex items-center gap-2 font-semibold text-ink">
                          <MailPlus size={17} className="text-moss" />
                          成员与邀请
                        </div>
                        <span className="text-xs text-ink/45">{overview.members.length} 名成员 · {overview.invitations.length} 个待接受邀请</span>
                      </div>
                      {governance ? (
                        <div className="grid border-b border-line bg-paper/70 text-sm md:grid-cols-4">
                          <div className="px-4 py-3 md:border-r md:border-line">
                            <p className="text-xs text-ink/45">所有者</p>
                            <p className="mt-1 text-xl font-semibold text-ink">{governance.roleCounts.owner}</p>
                            <p className={`mt-1 flex items-center gap-1 text-[11px] ${governance.ownerIntegrity.consistent ? "text-moss" : "text-berry"}`}>
                              {governance.ownerIntegrity.consistent ? <CheckCircle2 size={12} /> : <AlertTriangle size={12} />}
                              {governance.ownerIntegrity.consistent ? "最高负责人明确" : "所有者结构异常"}
                            </p>
                          </div>
                          <div className="px-4 py-3 md:border-r md:border-line">
                            <p className="text-xs text-ink/45">管理员</p>
                            <p className="mt-1 text-xl font-semibold text-ink">{governance.roleCounts.admin}</p>
                            <p className={`mt-1 flex items-center gap-1 text-[11px] ${governance.roleCounts.admin <= 2 ? "text-moss" : "text-gold"}`}>
                              {governance.roleCounts.admin <= 2 ? <CheckCircle2 size={12} /> : <AlertTriangle size={12} />}
                              {governance.roleCounts.admin <= 2 ? "治理人数适中" : "建议只保留真实负责治理的人"}
                            </p>
                          </div>
                          <div className="px-4 py-3 md:border-r md:border-line">
                            <p className="text-xs text-ink/45">业务成员</p>
                            <p className="mt-1 text-xl font-semibold text-ink">{governance.roleCounts.editor + governance.roleCounts.viewer}</p>
                            <p className="mt-1 text-[11px] text-ink/45">
                              {governance.roleCounts.editor} 编辑者 · {governance.roleCounts.viewer} 查看者
                            </p>
                          </div>
                          <div className="px-4 py-3">
                            <p className="text-xs text-ink/45">待接受邀请</p>
                            <p className="mt-1 text-xl font-semibold text-ink">{overview.invitations.length}</p>
                            <p className={`mt-1 flex items-center gap-1 text-[11px] ${overview.invitations.length === 0 ? "text-moss" : "text-gold"}`}>
                              {overview.invitations.length === 0 ? <CheckCircle2 size={12} /> : <Clock size={12} />}
                              {overview.invitations.length === 0 ? "无积压邀请" : "长期未接受应取消"}
                            </p>
                          </div>
                        </div>
                      ) : null}
                      <div className="grid gap-4 p-4 xl:grid-cols-[minmax(0,1.2fr)_minmax(320px,0.8fr)]">
                        <div className="min-w-0">
                          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
                            <div>
                              <h2 className="font-semibold text-ink">工作区成员</h2>
                              <p className="mt-1 text-xs text-ink/45">成员角色决定默认入口能力，细分资源授权在“资源授权”中处理。</p>
                            </div>
                            <div className="relative w-full sm:w-72">
                              <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink/35" />
                              <Input className="pl-9" placeholder="筛选姓名、邮箱或角色" value={memberFilter} onChange={(event) => setMemberFilter(event.target.value)} />
                            </div>
                          </div>
                          <div className="divide-y divide-line overflow-hidden rounded-md border border-line">
                            {filteredMembers.map((member) => {
                              const active = member.userId === selectedUserId
                              return (
                                <div key={member.userId} className={`grid gap-3 px-3 py-3 text-sm lg:grid-cols-[minmax(0,1.1fr)_minmax(220px,0.9fr)_160px_auto] lg:items-center ${active ? "bg-moss/10" : "bg-white"}`}>
                                  <button
                                    type="button"
                                    className="min-w-0 text-left"
                                    onClick={() => switchPermissionUser(member.userId)}
                                  >
                                    <span className="block truncate font-medium text-ink">{member.user.name || member.user.email}</span>
                                    <span className="block truncate text-xs text-ink/45">{member.user.email}</span>
                                  </button>
                                  <div className="min-w-0 rounded-md bg-paper px-3 py-2">
                                    <div className="flex flex-wrap items-center gap-2">
                                      <span className="rounded border border-line bg-white px-2 py-0.5 text-[11px] font-medium text-ink/65">{workspaceRoleLabel(member.role)}</span>
                                      {member.role === "owner" ? <span className="rounded bg-moss/10 px-2 py-0.5 text-[11px] text-moss">所有者保护</span> : null}
                                      {(member.accessSummary?.privateAppGrants ?? 0) + (member.accessSummary?.privateTableGrants ?? 0) > 0 ? (
                                        <span className="rounded bg-gold/10 px-2 py-0.5 text-[11px] text-gold">含私有资源</span>
                                      ) : null}
                                    </div>
                                    <p className="mt-1 line-clamp-2 text-xs leading-5 text-ink/55">{workspaceRoleDescription(member.role)}</p>
                                    <p className="mt-1 text-[11px] text-ink/40">{memberGrantSummaryText(member.accessSummary)}</p>
                                  </div>
                                  <div>
                                    <Select
                                      value={member.role === "owner" ? "owner" : member.role}
                                      disabled={!canEditPermissions || member.role === "owner" || savingKey === `workspace-role-${member.userId}` || memberSavingId === member.userId}
                                      onChange={(event) => {
                                        switchPermissionUser(member.userId)
                                        updateWorkspaceMemberRole(member, event.target.value, member.userId)
                                      }}
                                    >
                                      {member.role === "owner" ? <option value="owner">所有者</option> : null}
                                      {workspaceRoleOptions.map((option) => (
                                        <option key={option.value} value={option.value}>
                                          {option.label}
                                        </option>
                                      ))}
                                    </Select>
                                  </div>
                                  <div className="flex flex-wrap gap-2 justify-self-start lg:justify-self-end">
                                    {canTransferOwnership && member.userId !== overview.workspace.ownerId ? (
                                      <Button
                                        type="button"
                                        variant="ghost"
                                        className="text-moss hover:bg-moss/10"
                                        icon={<KeyRound size={15} />}
                                        disabled={savingKey === `workspace-owner-${member.userId}` || memberSavingId === member.userId}
                                        onClick={() => transferWorkspaceOwner(member)}
                                      >
                                        转为所有者
                                      </Button>
                                    ) : null}
                                    <Button
                                      type="button"
                                      variant="ghost"
                                      className="text-berry hover:bg-berry/10"
                                      icon={<Trash2 size={15} />}
                                      disabled={!canEditPermissions || member.role === "owner" || memberSavingId === member.userId}
                                      onClick={() => void removeWorkspaceMember(member)}
                                    >
                                      移除
                                    </Button>
                                  </div>
                                </div>
                              )
                            })}
                            {filteredMembers.length === 0 ? <p className="px-4 py-8 text-center text-sm text-ink/45">没有匹配的成员</p> : null}
                          </div>
                        </div>
                        <div className="space-y-4">
                          <form onSubmit={inviteWorkspaceMember} className="rounded-md border border-line bg-paper p-4">
                            <div className="mb-3">
                              <h2 className="font-semibold text-ink">邀请用户进入工作区</h2>
                              <p className="mt-1 text-xs text-ink/45">已注册邮箱会直接成为成员；未注册邮箱会进入待接受邀请。</p>
                            </div>
                            <div className="space-y-2">
                              <Input type="email" placeholder="成员邮箱" value={inviteEmail} onChange={(event) => setInviteEmail(event.target.value)} disabled={!canEditPermissions || savingKey === "workspace-invite"} />
                              <Select value={inviteRole} onChange={(event) => setInviteRole(event.target.value)} disabled={!canEditPermissions || savingKey === "workspace-invite"}>
                                {workspaceRoleOptions.map((option) => (
                                  <option key={option.value} value={option.value}>
                                    {option.label}
                                  </option>
                                ))}
                              </Select>
                              <p className="rounded-md bg-white px-3 py-2 text-xs leading-5 text-ink/55">{workspaceRoleDescription(inviteRole)}</p>
                              <Button className="w-full" type="submit" variant="primary" icon={<MailPlus size={16} />} disabled={!canEditPermissions || savingKey === "workspace-invite"}>
                                邀请 / 添加
                              </Button>
                            </div>
                          </form>
                          <div className="rounded-md border border-line bg-white">
                            <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
                              <div className="flex items-center gap-2 font-semibold text-ink">
                                <Clock size={16} className="text-gold" />
                                待接受邀请
                              </div>
                              <span className="text-xs text-ink/45">{overview.invitations.length}</span>
                            </div>
                            {overview.invitations.length === 0 ? (
                              <p className="px-4 py-6 text-sm text-ink/45">暂无待接受邀请</p>
                            ) : (
                              <div className="divide-y divide-line">
                                {overview.invitations.map((invitation) => (
                                  <div key={invitation.id} className="grid gap-2 px-4 py-3 text-sm">
                                    <div className="min-w-0">
                                      <p className="truncate font-medium text-ink">{invitation.email}</p>
                                      <p className="mt-1 text-xs text-ink/45">
                                        {workspaceRoleLabel(invitation.role)}
                                        {invitation.expiresAt ? ` · ${shortDate(invitation.expiresAt)} 过期` : ""}
                                      </p>
                                    </div>
                                    <Button
                                      type="button"
                                      variant="ghost"
                                      className="h-8 justify-self-start px-2 text-xs text-berry hover:bg-berry/10"
                                      icon={<Trash2 size={14} />}
                                      disabled={!canEditPermissions || invitationSavingId === invitation.id}
                                      onClick={() => void cancelWorkspaceInvitation(invitation)}
                                    >
                                      取消邀请
                                    </Button>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
                    </section>
                  ) : null}

                  {activeSection === "overview" ? (
                    <div className="space-y-4">
                  <section className="rounded-md border border-line bg-white">
                    <div className="grid gap-4 p-4 lg:grid-cols-[1fr_240px]">
                      <div className="min-w-0">
                        <div className="mb-3 flex flex-wrap items-center gap-2">
                          <span className="flex size-10 items-center justify-center rounded-md bg-ink text-white">
                            <Shield size={18} />
                          </span>
                          <div className="min-w-0">
                            <h2 className="truncate text-lg font-semibold text-ink">{preview.user.name || preview.user.email}</h2>
                            <p className="truncate text-sm text-ink/50">{preview.user.email}</p>
                          </div>
                          <span className="rounded border border-moss/30 bg-moss/10 px-2 py-1 text-xs font-medium text-moss">{workspaceRoleLabel(preview.workspaceRole)}</span>
                        </div>
                        <div className="mb-3 max-w-xs">
                          <p className="mb-1 text-xs text-ink/45">工作区角色</p>
                          <Select
                            value={selectedMember?.role === "owner" ? "owner" : selectedMember?.role ?? "viewer"}
                            disabled={!canEditPermissions || selectedMember?.role === "owner" || savingKey === `workspace-role-${selectedMember?.userId}`}
                            onChange={(event) => updateWorkspaceRole(event.target.value)}
                          >
                            {selectedMember?.role === "owner" ? <option value="owner">所有者</option> : null}
                            {workspaceRoleOptions.map((option) => (
                              <option key={option.value} value={option.value}>
                                {option.label}
                              </option>
                            ))}
                          </Select>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {preview.workspaceActions.map((action) => (
                            <span key={action} className={actionPill(action)}>
                              {actionLabels[action] ?? action}
                            </span>
                          ))}
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-2 text-sm">
                        <div className="rounded-md border border-line bg-paper px-3 py-2">
                          <p className="text-xs text-ink/45">应用</p>
                          <p className="mt-1 font-semibold text-ink">
                            {summary.apps.visible}/{summary.apps.total}
                          </p>
                        </div>
                        <div className="rounded-md border border-line bg-paper px-3 py-2">
                          <p className="text-xs text-ink/45">表</p>
                          <p className="mt-1 font-semibold text-ink">
                            {summary.tables.visible}/{summary.tables.total}
                          </p>
                        </div>
                        <div className="rounded-md border border-line bg-paper px-3 py-2">
                          <p className="text-xs text-ink/45">字段</p>
                          <p className="mt-1 font-semibold text-ink">
                            {summary.fields.visible}/{summary.fields.total}
                          </p>
                          <p className="text-[11px] text-ink/40">{summary.fields.editable ?? 0} 可编辑 · {summary.fields.manageable ?? 0} 可维护安全项</p>
                        </div>
                        <div className="rounded-md border border-line bg-paper px-3 py-2">
                          <p className="text-xs text-ink/45">记录</p>
                          <p className="mt-1 font-semibold text-ink">
                            {summary.records.visible}/{summary.records.total}
                          </p>
                        </div>
                      </div>
                    </div>
                  </section>
                  {memberAccessProfile ? (
                    <section className="rounded-md border border-line bg-white">
                      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3">
                        <div className="flex items-center gap-2 font-semibold text-ink">
                          <Gauge size={17} className="text-moss" />
                          成员有效权限解释
                        </div>
                        <span className="text-xs text-ink/45">{workspaceRoleDescription(preview.workspaceRole)}</span>
                      </div>
                      <div className="grid gap-3 p-4 xl:grid-cols-4">
                        <div className="rounded-md border border-line bg-paper px-3 py-3">
                          <p className="text-xs text-ink/45">可进入资源</p>
                          <p className="mt-1 text-lg font-semibold text-ink">
                            {memberAccessProfile.visibleApps.length} 应用 · {memberAccessProfile.visibleTables.length} 表
                          </p>
                          <p className="mt-2 text-xs leading-5 text-ink/55">
                            应用：{itemNames(memberAccessProfile.visibleApps)}
                            <br />
                            表：{itemNames(memberAccessProfile.visibleTables)}
                          </p>
                          <p className="mt-2 text-[11px] text-ink/40">
                            私有资源授权：{memberAccessProfile.privateVisibleApps.length + memberAccessProfile.privateVisibleTables.length} 项
                          </p>
                        </div>
                        <div className="rounded-md border border-line bg-paper px-3 py-3">
                          <p className="text-xs text-ink/45">不可见资源</p>
                          <p className="mt-1 text-lg font-semibold text-ink">
                            {memberAccessProfile.hiddenApps.length} 应用 · {memberAccessProfile.hiddenTables.length} 表
                          </p>
                          <p className="mt-2 text-xs leading-5 text-ink/55">
                            应用：{itemNames(memberAccessProfile.hiddenApps)}
                            <br />
                            表：{itemNames(memberAccessProfile.hiddenTables)}
                          </p>
                          <Button type="button" variant="ghost" className="mt-3 h-8 px-2 text-xs" onClick={() => switchResourcePane("tables")}>
                            调整表访问
                          </Button>
                        </div>
                        <div className="rounded-md border border-line bg-paper px-3 py-3">
                          <p className="text-xs text-ink/45">数据范围收口</p>
                          <p className="mt-1 text-lg font-semibold text-ink">{memberAccessProfile.restrictedTables.length} 张表</p>
                          <div className="mt-2 space-y-1">
                            {memberAccessProfile.restrictedTables.slice(0, 2).map((table) => (
                              <p key={table.id} className="text-xs leading-5 text-ink/55">
                                {table.name} · {tableDataScopeText(table)}
                              </p>
                            ))}
                            {memberAccessProfile.restrictedTables.length === 0 ? <p className="text-xs text-ink/55">可见表暂无字段、视图或记录范围限制。</p> : null}
                          </div>
                          <Button type="button" variant="ghost" className="mt-3 h-8 px-2 text-xs" onClick={() => switchResourcePane("records")}>
                            查看记录范围
                          </Button>
                        </div>
                        <div className="rounded-md border border-line bg-paper px-3 py-3">
                          <p className="text-xs text-ink/45">高风险动作</p>
                          <p className={`mt-1 text-lg font-semibold ${memberAccessProfile.riskTables.length === 0 ? "text-moss" : "text-berry"}`}>{memberAccessProfile.riskTables.length} 张表</p>
                          <div className="mt-2 space-y-1">
                            {memberAccessProfile.riskTables.slice(0, 2).map((table) => (
                              <p key={table.id} className="text-xs leading-5 text-ink/55">
                                {table.name} · {tableRiskActionText(table)}
                              </p>
                            ))}
                            {memberAccessProfile.riskTables.length === 0 ? <p className="text-xs text-ink/55">未发现该成员可执行导入、导出、删除、分享等高风险动作。</p> : null}
                          </div>
                          <Button type="button" variant="ghost" className="mt-3 h-8 px-2 text-xs" onClick={() => switchResourcePane("actions")}>
                            收口风险动作
                          </Button>
                        </div>
                      </div>
                      <div className="border-t border-line bg-paper px-4 py-2 text-xs text-ink/55">
                        授权来源摘要：{memberGrantSummaryText(selectedMember?.accessSummary)}；可管理表 {memberAccessProfile.manageableTables.length} 张。
                      </div>
                    </section>
                  ) : null}
                  <section className="rounded-md border border-line bg-white">
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3">
                      <div className="flex items-center gap-2 font-semibold text-ink">
                        <Sparkles size={17} className="text-gold" />
                        权限预设
                      </div>
                      {templatePlan ? <span className="text-xs text-ink/45">待确认计划 · {templatePlan.template.name}</span> : null}
                    </div>
                    <div className="grid gap-3 p-4 xl:grid-cols-[minmax(220px,1.2fr)_minmax(220px,1fr)_auto] xl:items-end">
                      <label className="text-xs text-ink/45">
                        <span className="mb-1 block">预设</span>
                        <Select
                          value={templateId}
                          disabled={!canUsePermissionTemplate || savingKey.startsWith("permission-template")}
                          onChange={(event) => setTemplateId(event.target.value as PermissionTemplateId)}
                        >
                          {permissionTemplateOptions.map((option) => (
                            <option key={option.value} value={option.value}>
                              {option.label}
                            </option>
                          ))}
                        </Select>
                        <span className="mt-1 block text-[11px] text-ink/40">{selectedTemplate.description}</span>
                      </label>
                      {selectedTemplate.scope === "app" ? (
                        <label className="text-xs text-ink/45">
                          <span className="mb-1 block">目标应用</span>
                          <Select
                            value={selectedTemplateAppId}
                            disabled={!canUsePermissionTemplate || preview.apps.length === 0 || savingKey.startsWith("permission-template")}
                            onChange={(event) => setTemplateAppId(event.target.value)}
                          >
                            {preview.apps.length === 0 ? <option value="">暂无应用</option> : null}
                            {preview.apps.map((app) => (
                              <option key={app.id} value={app.id}>
                                {app.name}
                              </option>
                            ))}
                          </Select>
                        </label>
                      ) : null}
                      {selectedTemplate.scope === "table" ? (
                        <label className="text-xs text-ink/45">
                          <span className="mb-1 block">目标表</span>
                          <Select
                            value={selectedTemplateTableId}
                            disabled={!canUsePermissionTemplate || preview.tables.length === 0 || savingKey.startsWith("permission-template")}
                            onChange={(event) => setTemplateTableId(event.target.value)}
                          >
                            {preview.tables.length === 0 ? <option value="">暂无表</option> : null}
                            {preview.tables.map((table) => (
                              <option key={table.id} value={table.id}>
                                {table.baseName} / {table.name}
                              </option>
                            ))}
                          </Select>
                        </label>
                      ) : null}
                      <div className="flex flex-wrap gap-2 xl:justify-end">
                        <Button
                          type="button"
                          variant="secondary"
                          icon={<Eye size={16} />}
                          disabled={!canUsePermissionTemplate || !selectedTemplateTargetReady || savingKey === "permission-template-preview"}
                          onClick={previewPermissionTemplatePlan}
                        >
                          预览计划
                        </Button>
                        <Button
                          type="button"
                          variant="primary"
                          icon={<Sparkles size={16} />}
                          disabled={!canUsePermissionTemplate || !selectedTemplateTargetReady || savingKey === "permission-template-apply"}
                          onClick={applyPermissionTemplatePlan}
                        >
                          应用预设
                        </Button>
                      </div>
                    </div>
                    {templatePlan ? (
                      <div className="border-t border-line bg-paper px-4 py-3 text-sm">
                        <div className="grid gap-2 md:grid-cols-3">
                          <div>
                            <p className="text-xs text-ink/45">工作区角色</p>
                            <p className="mt-1 font-medium text-ink">
                              {workspaceRoleLabel(templatePlan.member.beforeWorkspaceRole)} {"->"} {workspaceRoleLabel(templatePlan.member.afterWorkspaceRole)}
                            </p>
                          </div>
                          <div>
                            <p className="text-xs text-ink/45">应用角色变更</p>
                            <p className="mt-1 font-medium text-ink">{templatePlan.summary.appRolesChanged} 项</p>
                          </div>
                          <div>
                            <p className="text-xs text-ink/45">表角色变更</p>
                            <p className="mt-1 font-medium text-ink">{templatePlan.summary.tableRolesChanged} 项</p>
                          </div>
                        </div>
                        {templatePlan.changes.appRoles.length || templatePlan.changes.tableRoles.length ? (
                          <div className="mt-3 grid gap-2 lg:grid-cols-2">
                            {templatePlan.changes.appRoles.length ? (
                              <div className="rounded-md border border-line bg-white px-3 py-2">
                                <p className="mb-1 text-xs font-medium text-ink">应用</p>
                                <div className="space-y-1">
                                  {templatePlan.changes.appRoles.slice(0, 5).map((change) => (
                                    <p key={change.id} className="truncate text-xs text-ink/55">{templateChangeLabel(change, "app")}</p>
                                  ))}
                                  {templatePlan.changes.appRoles.length > 5 ? <p className="text-xs text-ink/35">另有 {templatePlan.changes.appRoles.length - 5} 项</p> : null}
                                </div>
                              </div>
                            ) : null}
                            {templatePlan.changes.tableRoles.length ? (
                              <div className="rounded-md border border-line bg-white px-3 py-2">
                                <p className="mb-1 text-xs font-medium text-ink">表</p>
                                <div className="space-y-1">
                                  {templatePlan.changes.tableRoles.slice(0, 5).map((change) => (
                                    <p key={change.id} className="truncate text-xs text-ink/55">{templateChangeLabel(change, "table")}</p>
                                  ))}
                                  {templatePlan.changes.tableRoles.length > 5 ? <p className="text-xs text-ink/35">另有 {templatePlan.changes.tableRoles.length - 5} 项</p> : null}
                                </div>
                              </div>
                            ) : null}
                          </div>
                        ) : null}
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {templatePlan.warnings.map((warning) => (
                            <span key={warning} className="rounded bg-gold/10 px-2 py-1 text-xs text-ink/55">
                              {warning}
                            </span>
                          ))}
                        </div>
                      </div>
                    ) : null}
                  </section>
                    </div>
                  ) : null}

                  {activeSection === "resources" ? (
                    <div className="space-y-4">
                  <PermissionResourceContextPanel
                    members={overview?.members ?? []}
                    selectedMember={selectedMember}
                    selectedUserId={selectedUserId}
                    canEditPermissions={canEditPermissions}
                    loading={loading}
                    onUserChange={switchPermissionUser}
                  />

                  <section className="rounded-md border border-line bg-white p-2">
                    <div className="grid gap-2 md:grid-cols-5">
                      {resourcePermissionPaneOptions.map((pane) => {
                        const active = activeResourcePane === pane.value
                        return (
                          <button
                            key={pane.value}
                            type="button"
                            className={`rounded-md border px-3 py-2 text-left transition ${
                              active ? "border-ink bg-ink text-white" : "border-transparent bg-paper text-ink hover:border-moss"
                            }`}
                            onClick={() => switchResourcePane(pane.value)}
                          >
                            <span className="block text-sm font-medium">{pane.label}</span>
                            <span className={`mt-1 block text-xs ${active ? "text-white/65" : "text-ink/45"}`}>{pane.description}</span>
                          </button>
                        )
                      })}
                    </div>
                  </section>

                  {activeResourcePane === "apps" ? (
                  <section className="rounded-md border border-line bg-white">
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3">
                      <div className="flex items-center gap-2 font-semibold text-ink">
                        <KeyRound size={17} className="text-gold" />
                        应用权限
                      </div>
                      <div className="relative w-full sm:w-72">
                        <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink/35" />
                        <Input className="pl-9" placeholder="筛选应用名" value={appFilter} onChange={(event) => setAppFilter(event.target.value)} />
                      </div>
                    </div>
                    {focusAppId ? (
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-gold/10 px-4 py-2 text-xs text-ink/65">
                        <span className="min-w-0 flex-1 truncate">
                          已定位应用：{focusedApp ? `${focusedApp.baseName ? `${focusedApp.baseName} / ` : ""}${focusedApp.name}` : "当前预览中未找到该应用"}
                        </span>
                        <Button type="button" variant="ghost" className="h-7 px-2 text-xs" onClick={clearFocusedResource}>
                          清除定位
                        </Button>
                      </div>
                    ) : null}
                    <div className="divide-y divide-line">
                      {filteredApps.length === 0 ? <p className="px-4 py-6 text-sm text-ink/45">{appFilter.trim() ? "没有匹配的应用" : "暂无应用"}</p> : null}
                      {appPagination.items.map((app) => {
                        const focused = app.id === focusAppId
                        return (
                        <article key={app.id} className={`grid gap-3 px-4 py-3 lg:grid-cols-[1fr_auto] ${focused ? "bg-gold/10" : ""}`}>
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className={`flex size-8 items-center justify-center rounded-md text-xs font-semibold ${colorClass(app.color)}`}>{app.icon || app.name.slice(0, 1)}</span>
                              <h3 className="truncate font-medium text-ink">{app.name}</h3>
                              <span className="rounded bg-paper px-2 py-1 text-xs text-ink/55">{visibilityLabel(app.visibility)}</span>
                              {app.appRole ? <span className="rounded bg-moss/10 px-2 py-1 text-xs text-moss">{memberRoleLabel(app.appRole)}</span> : null}
                              {!app.visible ? <span className="rounded bg-berry/10 px-2 py-1 text-xs text-berry">不可见</span> : null}
                            </div>
                            <p className="mt-2 text-xs text-ink/45">来源：{app.sources.join(" / ") || "无授权来源"}</p>
                            <div className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
                              <label className="text-xs text-ink/45">
                                <span className="mb-1 block">应用可见性</span>
                                <Select
                                  value={app.visibility}
                                  disabled={!canEditPermissions || savingKey === `app-visibility-${app.id}`}
                                  onChange={(event) => updateAppVisibility(app.id, event.target.value)}
                                >
                                  {visibilityOptions.map((option) => (
                                    <option key={option.value} value={option.value}>
                                      {option.label}
                                    </option>
                                  ))}
                                </Select>
                              </label>
                              <label className="text-xs text-ink/45">
                                <span className="mb-1 block">仪表盘策略</span>
                                <Select
                                  value={app.dashboardPolicy}
                                  disabled={!canEditPermissions || savingKey === `app-dashboard-${app.id}`}
                                  onChange={(event) => updateAppDashboardPolicy(app.id, event.target.value)}
                                >
                                  {dashboardPolicyOptions.map((option) => (
                                    <option key={option.value} value={option.value}>
                                      {option.label}
                                    </option>
                                  ))}
                                </Select>
                              </label>
                              <label className="text-xs text-ink/45">
                                <span className="mb-1 block">页面复制</span>
                                <Select
                                  value={app.pageCopyPolicy}
                                  disabled={!canEditPermissions || savingKey === `app-page-copy-${app.id}`}
                                  onChange={(event) => updateAppPageCopyPolicy(app.id, event.target.value)}
                                >
                                  {pageCopyPolicyOptions.map((option) => (
                                    <option key={option.value} value={option.value}>
                                      {option.label}
                                    </option>
                                  ))}
                                </Select>
                              </label>
                              <label className="text-xs text-ink/45">
                                <span className="mb-1 block">该成员应用角色</span>
                                <Select
                                  value={app.appRole ?? "none"}
                                  disabled={!canEditPermissions || !selectedEmail || savingKey === `app-role-${app.id}`}
                                  onChange={(event) => updateAppRole(app.id, event.target.value)}
                                >
                                  {memberRoleOptions.map((option) => (
                                    <option key={option.value} value={option.value}>
                                      {option.label}
                                    </option>
                                  ))}
                                </Select>
                              </label>
                            </div>
                          </div>
                          <div className="flex flex-wrap items-start gap-1.5 lg:justify-end">
                            {app.actions.map((action) => (
                              <span key={action} className={actionPill(action)}>
                                {actionLabels[action] ?? action}
                              </span>
                            ))}
                          </div>
                        </article>
                        )
                      })}
                    </div>
                    <PermissionResourcePagination
                      page={appPagination.page}
                      pageCount={appPagination.pageCount}
                      start={appPagination.start}
                      end={appPagination.end}
                      total={appPagination.total}
                      onPageChange={setAppPage}
                    />
                  </section>
                  ) : null}

                  {activeResourcePane !== "apps" ? (
                  <section className="rounded-md border border-line bg-white">
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3">
                      <div className="flex items-center gap-2 font-semibold text-ink">
                        <Table2 size={17} className="text-sky" />
                        {activeResourcePane === "tables" ? "表访问权限" : activeResourcePane === "records" ? "记录范围规则" : activeResourcePane === "fields" ? "字段与视图权限" : "风险动作策略"}
                      </div>
                      <div className="relative w-full sm:w-72">
                        <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink/35" />
                        <Input className="pl-9" placeholder="筛选表名" value={tableFilter} onChange={(event) => setTableFilter(event.target.value)} />
                      </div>
                    </div>
                    {focusTableId ? (
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-gold/10 px-4 py-2 text-xs text-ink/65">
                        <span className="min-w-0 flex-1 truncate">
                          已定位表：{focusedTable ? `${focusedTable.baseName} / ${focusedTable.name}` : "当前预览中未找到该表"}
                        </span>
                        <Button type="button" variant="ghost" className="h-7 px-2 text-xs" onClick={clearFocusedResource}>
                          清除定位
                        </Button>
                      </div>
                    ) : null}
                    {activeResourcePane === "actions" && governance ? (
                      <div className="grid border-b border-line bg-paper/70 text-sm md:grid-cols-4">
                        <div className="px-4 py-3 md:border-r md:border-line">
                          <p className="text-xs text-ink/45">成员级风险动作</p>
                          <p className="mt-1 text-xl font-semibold text-ink">{riskActionMemberOpenCount}</p>
                          <p className={`mt-1 flex items-center gap-1 text-[11px] ${riskActionMemberOpenCount === 0 ? "text-moss" : "text-berry"}`}>
                            {riskActionMemberOpenCount === 0 ? <CheckCircle2 size={12} /> : <AlertTriangle size={12} />}
                            {riskActionMemberOpenCount === 0 ? "成员级动作已收口" : "建议逐表确认"}
                          </p>
                        </div>
                        <div className="px-4 py-3 md:border-r md:border-line">
                          <p className="text-xs text-ink/45">数据流出入口</p>
                          <p className="mt-1 text-xl font-semibold text-ink">{riskActionDataEgressCount}</p>
                          <p className="mt-1 text-[11px] text-ink/45">
                            导出 {governance.actionStats.exportMembers} · 附件 {governance.actionStats.downloadMembers}
                          </p>
                        </div>
                        <div className="px-4 py-3 md:border-r md:border-line">
                          <p className="text-xs text-ink/45">分享与自动化</p>
                          <p className="mt-1 text-xl font-semibold text-ink">{riskActionAutomationShareCount}</p>
                          <p className="mt-1 text-[11px] text-ink/45">
                            自动化 {governance.actionStats.automationManagers} · 分享 {governance.actionStats.shareEnabled}
                          </p>
                        </div>
                        <div className="px-4 py-3">
                          <p className="text-xs text-ink/45">已关闭动作</p>
                          <p className="mt-1 text-xl font-semibold text-ink">
                            {riskActionDisabledCount}/{riskActionTotalSlots}
                          </p>
                          <p className={`mt-1 flex items-center gap-1 text-[11px] ${riskActionDisabledCount === riskActionTotalSlots && riskActionTotalSlots > 0 ? "text-moss" : "text-ink/45"}`}>
                            {riskActionDisabledCount === riskActionTotalSlots && riskActionTotalSlots > 0 ? <CheckCircle2 size={12} /> : <Shield size={12} />}
                            {riskActionTotalSlots > 0 ? "七类表级动作收口进度" : "暂无表可统计"}
                          </p>
                        </div>
                      </div>
                    ) : null}
                    <div className="divide-y divide-line">
                      {tablePagination.items.map((table) => {
                        const focused = table.id === focusTableId
                        const recordRuleRows = Array.from({ length: maxRecordRuleConditions }, (_, index) => recordRuleConditions(table.recordRule)[index] ?? null)
                        const recordRuleGroups = recordRuleGroupCount(table.recordRule)
                        return (
                          <article key={table.id} className={`px-4 py-4 ${focused ? "bg-gold/10" : ""}`}>
                            <div className="grid gap-3 xl:grid-cols-[1fr_320px]">
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="flex size-8 items-center justify-center rounded-md bg-sky text-xs font-semibold text-white">{table.icon || table.name.slice(0, 1)}</span>
                                  <h3 className="truncate font-medium text-ink">{table.name}</h3>
                                  <span className="rounded bg-paper px-2 py-1 text-xs text-ink/55">{table.baseName}</span>
                                  <span className="rounded bg-paper px-2 py-1 text-xs text-ink/55">{visibilityLabel(table.visibility)}</span>
                                  {table.tableRole ? <span className="rounded bg-moss/10 px-2 py-1 text-xs text-moss">{memberRoleLabel(table.tableRole)}</span> : null}
                                  {!table.visible ? <span className="rounded bg-berry/10 px-2 py-1 text-xs text-berry">不可见</span> : null}
                                </div>
                                <div className="mt-3 grid gap-2 text-sm md:grid-cols-3">
                                  <div className="rounded-md bg-paper px-3 py-2">
                                    <p className="flex items-center gap-1 text-xs text-ink/45">
                                      <Columns3 size={13} />
                                      字段
                                    </p>
                                    <p className="mt-1 font-medium text-ink">
                                      {table.fields.visible}/{table.fields.total} 可见 · {safePercent(table.fields.visible, table.fields.total)}%
                                    </p>
                                  </div>
                                  <div className="rounded-md bg-paper px-3 py-2">
                                    <p className="flex items-center gap-1 text-xs text-ink/45">
                                      <Eye size={13} />
                                      记录
                                    </p>
                                    <p className="mt-1 font-medium text-ink">
                                      {table.records.visible}/{table.records.total} 可见 · {safePercent(table.records.visible, table.records.total)}%
                                    </p>
                                  </div>
                                  <div className="rounded-md bg-paper px-3 py-2">
                                    <p className="flex items-center gap-1 text-xs text-ink/45">
                                      <LockKeyhole size={13} />
                                      记录范围
                                    </p>
                                    <p className="mt-1 truncate font-medium text-ink">{table.recordRuleLabel}</p>
                                  </div>
                                </div>
                                <p className="mt-2 text-xs text-ink/45">来源：{table.sources.join(" / ") || "无授权来源"}</p>
                                {activeResourcePane === "tables" ? (
                                <div className="mt-3 grid gap-2 sm:grid-cols-2">
                                  <label className="text-xs text-ink/45">
                                    <span className="mb-1 block">表可见性</span>
                                    <Select
                                      value={table.visibility}
                                      disabled={!canEditPermissions || savingKey === `table-visibility-${table.id}`}
                                      onChange={(event) => updateTableVisibility(table.id, event.target.value)}
                                    >
                                      {visibilityOptions.map((option) => (
                                        <option key={option.value} value={option.value}>
                                          {option.label}
                                        </option>
                                      ))}
                                    </Select>
                                  </label>
                                  <label className="text-xs text-ink/45">
                                    <span className="mb-1 block">该成员表角色</span>
                                    <Select
                                      value={table.tableRole ?? "none"}
                                      disabled={!canEditPermissions || !selectedEmail || savingKey === `table-role-${table.id}`}
                                      onChange={(event) => updateTableRole(table.id, event.target.value)}
                                    >
                                      {memberRoleOptions.map((option) => (
                                        <option key={option.value} value={option.value}>
                                          {option.label}
                                        </option>
                                      ))}
                                    </Select>
                                  </label>
                                </div>
                                ) : null}
                                {activeResourcePane === "records" ? (
                                <div className="mt-3 grid gap-2 sm:grid-cols-2">
                                  <label className="text-xs text-ink/45">
                                    <span className="mb-1 block">记录范围</span>
                                    <Select
                                      value={table.recordScope}
                                      disabled={!canEditPermissions || savingKey === `record-scope-${table.id}`}
                                      onChange={(event) => updateRecordScope(table, event.target.value)}
                                    >
                                      {recordScopeOptions.map((option) => (
                                        <option key={option.value} value={option.value} disabled={option.value === "ownerField" && table.fields.userOptions.length === 0}>
                                          {option.label}
                                        </option>
                                      ))}
                                    </Select>
                                  </label>
                                  <div className="flex items-end">
                                    <Button
                                      type="button"
                                      variant="secondary"
                                      disabled={!canEditPermissions || savingKey === `impact-${table.id}`}
                                      onClick={() =>
                                        previewTableAccessImpact(table.id, {
                                          visibility: table.visibility,
                                          recordScope: table.recordScope,
                                          recordOwnerFieldId: table.recordOwnerFieldId ?? null,
                                          recordRule: table.recordRule ?? null,
                                          recordRoleRules: table.recordRoleRules ?? {},
                                          importPolicy: table.importPolicy,
                                          exportPolicy: table.exportPolicy,
                                          downloadPolicy: table.downloadPolicy,
                                          deletePolicy: table.deletePolicy,
                                          copyPolicy: table.copyPolicy,
                                          automationPolicy: table.automationPolicy,
                                          sharePolicy: table.sharePolicy
                                        })
                                      }
                                    >
                                      预览影响
                                    </Button>
                                  </div>
                                  {table.recordScope === "ownerField" ? (
                                    <label className="text-xs text-ink/45">
                                      <span className="mb-1 block">负责人字段</span>
                                      <Select
                                        value={table.recordOwnerFieldId ?? ""}
                                        disabled={!canEditPermissions || table.fields.userOptions.length === 0 || savingKey === `record-owner-${table.id}`}
                                        onChange={(event) => updateRecordOwnerField(table, event.target.value)}
                                      >
                                        {table.fields.userOptions.length === 0 ? <option value="">暂无用户字段</option> : null}
                                        {table.fields.userOptions.map((field) => (
                                          <option key={field.id} value={field.id}>
                                            {field.name}
                                          </option>
                                        ))}
                                      </Select>
                                    </label>
                                  ) : null}
                                  {table.recordScope === "filter" ? (
                                    <form className="rounded-md border border-line bg-white p-2 sm:col-span-2" onSubmit={(event) => saveRecordFilter(event, table)}>
                                      <div className="flex flex-wrap items-center justify-between gap-2">
                                        <label className="text-xs text-ink/45">
                                          <span className="mb-1 block">条件关系</span>
                                          <Select name="operatorMode" defaultValue={table.recordRule?.operator ?? "and"} disabled={!canEditPermissions}>
                                            <option value="and">全部满足</option>
                                            <option value="or">任一满足</option>
                                          </Select>
                                        </label>
                                        <span className="text-xs text-ink/40">
                                          最多 {maxRecordRuleConditions} 条，当前为{recordRuleGroups > 1 ? "嵌套规则" : recordRuleOperatorLabel(table.recordRule?.operator)}
                                        </span>
                                      </div>
                                      <div className="mt-2 grid gap-2">
                                        {recordRuleRows.map((condition, index) => {
                                          const enabled = index === 0 || Boolean(condition)
                                          return (
                                            <div key={index} className="grid gap-2 rounded border border-line bg-paper p-2 xl:grid-cols-[92px_1fr_140px_1fr] xl:items-end">
                                              <label className="flex h-9 items-center gap-2 text-xs text-ink/55">
                                                <input
                                                  type="checkbox"
                                                  name="conditionEnabled"
                                                  value={index}
                                                  defaultChecked={enabled}
                                                  disabled={!canEditPermissions || index === 0}
                                                  className="size-3 accent-moss"
                                                />
                                                {index === 0 ? <input type="hidden" name="conditionEnabled" value="0" /> : null}
                                                {recordRuleConditionLabel(index)}
                                              </label>
                                              <label className="text-xs text-ink/45">
                                                <span className="mb-1 block">字段</span>
                                                <Select name={`fieldId-${index}`} defaultValue={condition?.fieldId ?? table.fields.items[0]?.id ?? ""} disabled={!canEditPermissions}>
                                                  {table.fields.items.map((field) => (
                                                    <option key={field.id} value={field.id}>
                                                      {field.name}
                                                    </option>
                                                  ))}
                                                </Select>
                                              </label>
                                              <label className="text-xs text-ink/45">
                                                <span className="mb-1 block">条件</span>
                                                <Select name={`operator-${index}`} defaultValue={condition?.operator ?? (index === 0 ? "isNotEmpty" : "equals")} disabled={!canEditPermissions}>
                                                  {recordRuleOperatorOptions.map((option) => (
                                                    <option key={option.value} value={option.value}>
                                                      {option.label}
                                                    </option>
                                                  ))}
                                                </Select>
                                              </label>
                                              <label className="text-xs text-ink/45">
                                                <span className="mb-1 block">匹配值</span>
                                                <Input name={`value-${index}`} defaultValue={String(condition?.value ?? "")} placeholder="为空/不为空可留空" disabled={!canEditPermissions} />
                                              </label>
                                            </div>
                                          )
                                        })}
                                      </div>
                                      <label className="mt-3 block text-xs text-ink/45">
                                        <span className="mb-1 block">高级规则 JSON</span>
                                        <Textarea name="advancedRecordRule" defaultValue={recordRuleJson(table.recordRule)} disabled={!canEditPermissions} spellCheck={false} className="font-mono text-xs" />
                                      </label>
                                      <div className="mt-2 flex flex-wrap justify-end gap-2">
                                        <Button type="submit" name="intent" value="preview" variant="secondary" disabled={!canEditPermissions || savingKey === `impact-${table.id}`}>
                                          预览影响
                                        </Button>
                                        <Button type="submit" name="intent" value="save" variant="primary" disabled={!canEditPermissions || savingKey === `record-filter-${table.id}`}>
                                          保存条件
                                        </Button>
                                        <Button type="submit" name="intent" value="advanced-preview" variant="secondary" disabled={!canEditPermissions || savingKey === `impact-${table.id}`}>
                                          预览高级规则
                                        </Button>
                                        <Button type="submit" name="intent" value="advanced-save" variant="primary" disabled={!canEditPermissions || savingKey === `record-filter-${table.id}`}>
                                          保存高级规则
                                        </Button>
                                      </div>
                                    </form>
                                  ) : null}
                                </div>
                                ) : null}
                                {activeResourcePane === "records" ? (
                                <div className="mt-3 border-t border-line pt-3">
                                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                                    <p className="text-xs font-medium text-ink">按表角色覆盖记录范围</p>
                                    <span className="text-xs text-ink/40">默认：{table.baseRecordRuleLabel ?? table.recordRuleLabel}</span>
                                  </div>
                                  <div className="grid gap-2 md:grid-cols-2">
                                    {recordRuleRoleOptions.map((role) => {
                                      const rule = table.recordRoleRules?.[role.value] ?? null
                                      return (
                                        <div key={role.value} className="grid gap-2 rounded-md bg-paper p-2 text-xs">
                                          <div className="flex items-center justify-between gap-2">
                                            <span className="font-medium text-ink">{role.label}</span>
                                            <span className="truncate text-ink/40">{table.recordRoleRuleLabels?.[role.value] ?? "继承表规则"}</span>
                                          </div>
                                          <Select
                                            value={rule?.recordScope ?? ""}
                                            disabled={!canEditPermissions || savingKey === `record-role-rule-${table.id}-${role.value}`}
                                            onChange={(event) => updateRecordRoleScope(table, role.value, event.target.value)}
                                          >
                                            {recordRoleScopeOptions.map((option) => (
                                              <option key={option.value || "inherit"} value={option.value} disabled={option.value === "ownerField" && table.fields.userOptions.length === 0}>
                                                {option.label}
                                              </option>
                                            ))}
                                          </Select>
                                          {rule?.recordScope === "ownerField" ? (
                                            <Select
                                              value={rule.recordOwnerFieldId ?? ""}
                                              disabled={!canEditPermissions || table.fields.userOptions.length === 0 || savingKey === `record-role-rule-${table.id}-${role.value}`}
                                              onChange={(event) => updateRecordRoleOwnerField(table, role.value, event.target.value)}
                                            >
                                              {table.fields.userOptions.map((field) => (
                                                <option key={field.id} value={field.id}>
                                                  {field.name}
                                                </option>
                                              ))}
                                            </Select>
                                          ) : null}
                                        </div>
                                      )
                                    })}
                                  </div>
                                </div>
                                ) : null}
                                {activeResourcePane === "actions" ? (
                                <div className="mt-3 grid gap-4 xl:grid-cols-3">
                                  <div className="min-w-0 border-l-2 border-berry/25 pl-3">
                                    <div className="flex items-center gap-1.5 text-xs font-medium text-ink">
                                      <Trash2 size={13} className="text-berry" />
                                      写入与删除
                                    </div>
                                    <div className="mt-2 grid gap-2 sm:grid-cols-2 xl:grid-cols-1">
                                      <label className="text-xs text-ink/45">
                                        <span className="mb-1 block">记录删除</span>
                                        <Select
                                          value={table.deletePolicy}
                                          disabled={!canEditPermissions || savingKey === `delete-policy-${table.id}`}
                                          onChange={(event) => updateDeletePolicy(table.id, event.target.value)}
                                        >
                                          {deletePolicyOptions.map((option) => (
                                            <option key={option.value} value={option.value}>
                                              {option.label}
                                            </option>
                                          ))}
                                        </Select>
                                      </label>
                                      <label className="text-xs text-ink/45">
                                        <span className="mb-1 block">导入策略</span>
                                        <Select
                                          value={table.importPolicy}
                                          disabled={!canEditPermissions || savingKey === `import-policy-${table.id}`}
                                          onChange={(event) => updateImportPolicy(table.id, event.target.value)}
                                        >
                                          {importPolicyOptions.map((option) => (
                                            <option key={option.value} value={option.value}>
                                              {option.label}
                                            </option>
                                          ))}
                                        </Select>
                                      </label>
                                    </div>
                                  </div>
                                  <div className="min-w-0 border-l-2 border-sky/25 pl-3">
                                    <div className="flex items-center gap-1.5 text-xs font-medium text-ink">
                                      <FileDown size={13} className="text-sky" />
                                      数据流转
                                    </div>
                                    <div className="mt-2 grid gap-2 sm:grid-cols-2 xl:grid-cols-1">
                                      <label className="text-xs text-ink/45">
                                        <span className="mb-1 block">导出策略</span>
                                        <Select
                                          value={table.exportPolicy}
                                          disabled={!canEditPermissions || savingKey === `export-policy-${table.id}`}
                                          onChange={(event) => updateExportPolicy(table.id, event.target.value)}
                                        >
                                          {exportPolicyOptions.map((option) => (
                                            <option key={option.value} value={option.value}>
                                              {option.label}
                                            </option>
                                          ))}
                                        </Select>
                                      </label>
                                      <label className="text-xs text-ink/45">
                                        <span className="mb-1 block">附件下载</span>
                                        <Select
                                          value={table.downloadPolicy}
                                          disabled={!canEditPermissions || savingKey === `download-policy-${table.id}`}
                                          onChange={(event) => updateDownloadPolicy(table.id, event.target.value)}
                                        >
                                          {downloadPolicyOptions.map((option) => (
                                            <option key={option.value} value={option.value}>
                                              {option.label}
                                            </option>
                                          ))}
                                        </Select>
                                      </label>
                                      <label className="text-xs text-ink/45">
                                        <span className="mb-1 block">复制策略</span>
                                        <Select
                                          value={table.copyPolicy}
                                          disabled={!canEditPermissions || savingKey === `copy-policy-${table.id}`}
                                          onChange={(event) => updateCopyPolicy(table.id, event.target.value)}
                                        >
                                          {copyPolicyOptions.map((option) => (
                                            <option key={option.value} value={option.value}>
                                              {option.label}
                                            </option>
                                          ))}
                                        </Select>
                                      </label>
                                    </div>
                                  </div>
                                  <div className="min-w-0 border-l-2 border-moss/25 pl-3">
                                    <div className="flex items-center gap-1.5 text-xs font-medium text-ink">
                                      <Sparkles size={13} className="text-moss" />
                                      协作与自动化
                                    </div>
                                    <div className="mt-2 grid gap-2 sm:grid-cols-2 xl:grid-cols-1">
                                      <label className="text-xs text-ink/45">
                                        <span className="mb-1 block">自动化管理</span>
                                        <Select
                                          value={table.automationPolicy}
                                          disabled={!canEditPermissions || savingKey === `automation-policy-${table.id}`}
                                          onChange={(event) => updateAutomationPolicy(table.id, event.target.value)}
                                        >
                                          {automationPolicyOptions.map((option) => (
                                            <option key={option.value} value={option.value}>
                                              {option.label}
                                            </option>
                                          ))}
                                        </Select>
                                      </label>
                                      <label className="text-xs text-ink/45">
                                        <span className="mb-1 block">分享策略</span>
                                        <Select
                                          value={table.sharePolicy}
                                          disabled={!canEditPermissions || savingKey === `share-policy-${table.id}`}
                                          onChange={(event) => updateSharePolicy(table.id, event.target.value)}
                                        >
                                          {sharePolicyOptions.map((option) => (
                                            <option key={option.value} value={option.value}>
                                              {option.label}
                                            </option>
                                          ))}
                                        </Select>
                                      </label>
                                    </div>
                                  </div>
                                </div>
                                ) : null}
                                {activeResourcePane === "fields" ? (
                                <>
                                <div className="mt-3 grid gap-2 lg:grid-cols-3">
                                  <div className="rounded-md border border-moss/25 bg-moss/10 px-3 py-2">
                                    <p className="flex items-center gap-1.5 text-xs font-medium text-moss">
                                      <CheckCircle2 size={13} />
                                      可委派安全项
                                    </p>
                                    <p className="mt-1 text-[11px] leading-5 text-ink/55">字段名、排序、普通字段必填、角色矩阵、单选/多选选项。</p>
                                  </div>
                                  <div className="rounded-md border border-gold/30 bg-gold/10 px-3 py-2">
                                    <p className="flex items-center gap-1.5 text-xs font-medium text-ink">
                                      <LockKeyhole size={13} className="text-gold" />
                                      保留表管理者
                                    </p>
                                    <p className="mt-1 text-[11px] leading-5 text-ink/55">新增/删除字段、字段类型、公式/关联/查找/汇总配置、被依赖字段改名。</p>
                                  </div>
                                  <div className="rounded-md border border-sky/20 bg-sky/10 px-3 py-2">
                                    <p className="flex items-center gap-1.5 text-xs font-medium text-sky">
                                      <Shield size={13} />
                                      双重校验
                                    </p>
                                    <p className="mt-1 text-[11px] leading-5 text-ink/55">被委派者仍需具备表编辑能力和该字段管理矩阵授权。</p>
                                  </div>
                                </div>
                                {table.fields.hidden.length ? (
                                  <div className="mt-3 flex flex-wrap gap-1.5">
                                    {table.fields.hidden.slice(0, 6).map((field) => (
                                      <span key={field.id} title={field.reason} className="rounded border border-berry/20 bg-berry/10 px-2 py-1 text-xs text-berry">
                                        隐藏：{field.name}
                                      </span>
                                    ))}
                                    {table.fields.hidden.length > 6 ? <span className="rounded bg-paper px-2 py-1 text-xs text-ink/45">+{table.fields.hidden.length - 6}</span> : null}
                                  </div>
                                ) : null}
                                <div className="mt-3 rounded-md border border-line bg-paper">
                                  <div className="flex items-center justify-between gap-3 border-b border-line px-3 py-2">
                                    <p className="text-xs font-medium text-ink">视图可见性</p>
                                    <span className="text-xs text-ink/45">{table.views.visible}/{table.views.total} 可见</span>
                                  </div>
                                  <div className="max-h-44 overflow-auto">
                                    {table.views.items.length ? (
                                      table.views.items.map((view) => (
                                        <div key={view.id} className="grid gap-2 border-b border-line px-3 py-2 text-xs last:border-b-0 sm:grid-cols-[1fr_150px] sm:items-center">
                                          <div className="min-w-0">
                                            <div className="flex flex-wrap items-center gap-1.5">
                                              <span className="truncate font-medium text-ink">{view.name}</span>
                                              <span className="rounded bg-white px-1.5 py-0.5 text-ink/45">{viewTypeLabel(view.type)}</span>
                                              {!view.visible ? <span className="rounded bg-berry/10 px-1.5 py-0.5 text-berry">当前成员不可见</span> : null}
                                            </div>
                                            {view.reason ? <p className="mt-1 truncate text-ink/40">{view.reason}</p> : null}
                                          </div>
                                          <Select
                                            value={view.visibility}
                                            disabled={!canEditPermissions || savingKey === `view-visibility-${view.id}`}
                                            onChange={(event) => updateViewVisibilityWithImpact(table.id, view.id, event.target.value)}
                                          >
                                            {viewVisibilityOptions.map((option) => (
                                              <option key={option.value} value={option.value}>
                                                {option.label}
                                              </option>
                                            ))}
                                          </Select>
                                        </div>
                                      ))
                                    ) : (
                                      <p className="px-3 py-3 text-xs text-ink/45">暂无视图</p>
                                    )}
                                  </div>
                                </div>
                                <div className="mt-3 rounded-md border border-line bg-paper">
                                  <div className="flex items-center justify-between gap-3 border-b border-line px-3 py-2">
                                    <p className="text-xs font-medium text-ink">字段可见性、角色矩阵与安全项</p>
                                    <span className="text-xs text-ink/45">{table.fields.visible}/{table.fields.total} 可见 · {table.fields.editable ?? 0} 可编辑 · {table.fields.manageable ?? 0} 可维护安全项</span>
                                  </div>
                                  <div className="max-h-56 overflow-auto">
                                    {table.fields.items.map((field) => (
                                      <div key={field.id} className="grid gap-2 border-b border-line px-3 py-2 text-xs last:border-b-0 xl:grid-cols-[minmax(180px,1fr)_150px_120px_minmax(360px,1.5fr)] xl:items-center">
                                        <div className="min-w-0">
                                          <div className="flex flex-wrap items-center gap-1.5">
                                            <span className="truncate font-medium text-ink">{field.name}</span>
                                            <span className="rounded bg-white px-1.5 py-0.5 text-ink/45">{fieldTypeLabel(field.type)}</span>
                                            {field.isPrimary ? <span className="rounded bg-moss/10 px-1.5 py-0.5 text-moss">主字段</span> : null}
                                            {field.isRequired ? <span className="rounded bg-berry/10 px-1.5 py-0.5 text-berry">必填</span> : null}
                                            {field.policyMode === "role" ? <span className="rounded bg-sky/10 px-1.5 py-0.5 text-sky">角色矩阵</span> : null}
                                            {!field.visible ? <span className="rounded bg-berry/10 px-1.5 py-0.5 text-berry">当前成员不可见</span> : null}
                                            {field.visible && !field.editable ? <span className="rounded bg-amber-100 px-1.5 py-0.5 text-amber-700">当前成员只读</span> : null}
                                            {field.manageable ? <span className="rounded bg-moss/10 px-1.5 py-0.5 text-moss">可维护安全项</span> : null}
                                          </div>
                                          {field.reason ? <p className="mt-1 truncate text-ink/40">{field.reason}</p> : null}
                                          <div className="mt-1 flex flex-wrap gap-1.5">
                                            <span
                                              className={`inline-flex h-6 items-center gap-1 rounded border px-1.5 text-[11px] ${
                                                field.structure.deleteState === "blocked"
                                                  ? "border-berry/20 bg-berry/10 text-berry"
                                                  : "border-gold/30 bg-gold/10 text-ink/60"
                                              }`}
                                            >
                                              <LockKeyhole size={11} />
                                              删除：{field.structure.deleteReason}
                                            </span>
                                            <span className="inline-flex h-6 items-center gap-1 rounded border border-line bg-white px-1.5 text-[11px] text-ink/50">
                                              <Shield size={11} />
                                              {field.structure.typeConfigReason}
                                            </span>
                                          </div>
                                        </div>
                                        <Select
                                          value={field.visibility}
                                          disabled={!canEditPermissions || savingKey === `field-visibility-${field.id}`}
                                          onChange={(event) => updateFieldVisibility(table.id, field.id, event.target.value)}
                                        >
                                          {visibilityOptions.map((option) => (
                                            <option key={option.value} value={option.value}>
                                              {option.label}
                                            </option>
                                          ))}
                                        </Select>
                                        <div className="rounded border border-line bg-white px-2 py-1.5">
                                          <label className={`flex h-7 items-center justify-between gap-2 ${fieldSupportsRequired(field) && canEditPermissions ? "cursor-pointer" : ""}`}>
                                            <span className="font-medium text-ink/55">必填</span>
                                            <input
                                              type="checkbox"
                                              className="size-4 accent-moss"
                                              checked={field.isRequired}
                                              disabled={!canEditPermissions || !fieldSupportsRequired(field) || savingKey === `field-required-${field.id}`}
                                              onChange={(event) => updateFieldRequired(table, field, event.target.checked)}
                                            />
                                          </label>
                                          {!fieldSupportsRequired(field) ? <p className="mt-1 text-[11px] text-ink/35">派生字段不可设</p> : null}
                                        </div>
                                        <div className="grid gap-1.5 md:grid-cols-3">
                                          {[
                                            { key: "read" as const, label: "查看", roles: field.readRoles },
                                            { key: "update" as const, label: "编辑", roles: field.updateRoles },
                                            { key: "manage" as const, label: "管理", roles: field.manageRoles }
                                          ].map((group) => (
                                            <div key={group.key} className="rounded border border-line bg-white px-2 py-1.5">
                                              <p className="mb-1 text-[11px] font-medium text-ink/55">{group.label}</p>
                                              <div className="flex flex-wrap gap-1">
                                                {fieldReadRoleOptions.map((role) => {
                                                  const checked = group.roles.includes(role.value) || role.value === "manager"
                                                  const disabled = !canEditPermissions || role.value === "manager" || savingKey === `field-${group.key}-roles-${field.id}-${role.value}`
                                                  return (
                                                    <label
                                                      key={role.value}
                                                      className={`inline-flex h-7 items-center gap-1 rounded border px-1.5 text-[11px] ${
                                                        checked ? "border-moss/30 bg-moss/10 text-moss" : "border-line bg-white text-ink/50"
                                                      } ${disabled ? "opacity-75" : "cursor-pointer hover:border-moss"}`}
                                                    >
                                                      <input
                                                        type="checkbox"
                                                        className="size-3 accent-moss"
                                                        checked={checked}
                                                        disabled={disabled}
                                                        onChange={(event) => updateFieldActionRoles(table, field, group.key, role.value, event.target.checked)}
                                                      />
                                                      {role.label}
                                                    </label>
                                                  )
                                                })}
                                              </div>
                                            </div>
                                          ))}
                                        </div>
                                        <form className="rounded border border-line bg-white px-2.5 py-2 xl:col-span-4" onSubmit={(event) => updateFieldSafeSettings(event, field)}>
                                          <div className="grid gap-2 md:grid-cols-[minmax(0,1fr)_120px_112px] md:items-end">
                                            <label className="min-w-0">
                                              <span className="mb-1 block text-[11px] font-medium text-ink/55">字段名</span>
                                              <Input
                                                key={`${field.id}-${field.name}`}
                                                name="fieldName"
                                                defaultValue={field.name}
                                                placeholder="字段名"
                                                disabled={!canEditPermissions || savingKey === `field-structure-${field.id}`}
                                              />
                                            </label>
                                            <label>
                                              <span className="mb-1 block text-[11px] font-medium text-ink/55">排序</span>
                                              <Input
                                                key={`${field.id}-${field.sortOrder}`}
                                                type="number"
                                                name="sortOrder"
                                                defaultValue={field.sortOrder}
                                                step={100}
                                                disabled={!canEditPermissions || savingKey === `field-structure-${field.id}`}
                                              />
                                            </label>
                                            <Button type="submit" variant="secondary" className="w-full" disabled={!canEditPermissions || savingKey === `field-structure-${field.id}`}>
                                              保存设置
                                            </Button>
                                          </div>
                                        </form>
                                        {fieldSupportsOptionManagement(field) ? (
                                          <form
                                            className="rounded border border-line bg-white px-2.5 py-2 xl:col-span-4"
                                            onSubmit={(event) => updateFieldSelectOptions(event, field)}
                                          >
                                            <div className="grid gap-2 md:grid-cols-[minmax(0,1fr)_112px] md:items-end">
                                              <label className="min-w-0">
                                                <span className="mb-1 block text-[11px] font-medium text-ink/55">选项</span>
                                                <Textarea
                                                  key={`${field.id}-${fieldOptionsToText(field)}`}
                                                  name="selectOptions"
                                                  defaultValue={fieldOptionsToText(field)}
                                                  placeholder="每行一个选项"
                                                  className="min-h-20"
                                                  disabled={!canEditPermissions || savingKey === `field-options-${field.id}`}
                                                />
                                              </label>
                                              <Button
                                                type="submit"
                                                variant="secondary"
                                                className="w-full"
                                                disabled={!canEditPermissions || savingKey === `field-options-${field.id}`}
                                              >
                                                保存选项
                                              </Button>
                                            </div>
                                            <p className="mt-1 text-[11px] text-ink/35">删除选项不会删除记录值，但旧值可能显示为原选项 ID。</p>
                                          </form>
                                        ) : null}
                                      </div>
                                    ))}
                                  </div>
                                </div>
                                </>
                                ) : null}
                              </div>
                              <div className="flex flex-col gap-2 xl:items-end">
                                <div className="flex flex-wrap gap-1.5 xl:justify-end">
                                  {table.actions.map((action) => (
                                    <span key={action} className={actionPill(action)}>
                                      {actionLabels[action] ?? action}
                                    </span>
                                  ))}
                                  {table.actions.length === 0 ? <span className="rounded border border-line bg-paper px-2 py-1 text-xs text-ink/45">无操作权限</span> : null}
                                </div>
                                {table.firstViewId ? (
                                  <Link
                                    href={`/tables/${table.id}/views/${table.firstViewId}`}
                                    className="inline-flex h-9 items-center justify-center rounded-md border border-line bg-white px-3 text-sm font-medium text-ink hover:border-moss hover:text-moss"
                                  >
                                    打开表
                                  </Link>
                                ) : null}
                              </div>
                            </div>
                          </article>
                        )
                      })}
                      {filteredTables.length === 0 ? <p className="px-4 py-8 text-center text-sm text-ink/45">没有匹配的表</p> : null}
                    </div>
                    <PermissionResourcePagination
                      page={tablePagination.page}
                      pageCount={tablePagination.pageCount}
                      start={tablePagination.start}
                      end={tablePagination.end}
                      total={tablePagination.total}
                      onPageChange={setTablePage}
                    />
                  </section>
                  ) : null}

                    </div>
                  ) : null}

                  {activeSection === "governance" && governance ? (
                    <div className="space-y-4">
                      <section className="rounded-md border border-line bg-white">
                        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3">
                          <div className="flex items-center gap-2 font-semibold text-ink">
                            <Gauge size={17} className="text-moss" />
                            治理看板
                          </div>
                          <span className="text-xs text-ink/45">面向上线前巡检的权限风险态势</span>
                        </div>
                        <div className="grid gap-3 p-4 sm:grid-cols-2 xl:grid-cols-4">
                          <div className="rounded-md border border-berry/25 bg-berry/10 px-3 py-3">
                            <p className="text-xs text-berry">高风险</p>
                            <p className="mt-1 text-2xl font-semibold text-ink">{governance.riskCounts.high}</p>
                            <p className="mt-1 text-xs text-ink/45">高危动作与结构风险需优先确认</p>
                          </div>
                          <div className="rounded-md border border-gold/30 bg-gold/10 px-3 py-3">
                            <p className="text-xs text-ink/55">需关注</p>
                            <p className="mt-1 text-2xl font-semibold text-ink">{governance.riskCounts.medium}</p>
                            <p className="mt-1 text-xs text-ink/45">邀请、分享、记录范围等</p>
                          </div>
                          <div className="rounded-md border border-line bg-paper px-3 py-3">
                            <p className="text-xs text-ink/45">已关闭导入</p>
                            <p className="mt-1 text-2xl font-semibold text-ink">
                              {governance.actionStats.importDisabled}/{preview.tables.length}
                            </p>
                            <p className="mt-1 text-xs text-ink/45">表级导入策略收口进度</p>
                          </div>
                          <div className="rounded-md border border-line bg-paper px-3 py-3">
                            <p className="text-xs text-ink/45">审计总数</p>
                            <p className="mt-1 text-2xl font-semibold text-ink">{auditRetention?.totalCount ?? overview.audit.length}</p>
                            <p className="mt-1 text-xs text-ink/45">权限变更可追溯记录</p>
                          </div>
                        </div>
                      </section>

                      <section className="rounded-md border border-line bg-white">
                        <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
                          <div className="flex items-center gap-2 font-semibold text-ink">
                            <AlertTriangle size={17} className="text-gold" />
                            风险清单
                          </div>
                          <span className="text-xs text-ink/45">{governance.risks.length} 项</span>
                        </div>
                        {governance.risks.length === 0 ? (
                          <div className="flex items-center gap-2 px-4 py-6 text-sm text-moss">
                            <CheckCircle2 size={17} />
                            当前未发现需要关注的权限治理风险
                          </div>
                        ) : (
                          <div className="divide-y divide-line">
                            {governance.risks.map((risk) => (
                              <article key={risk.id} className="grid gap-3 px-4 py-3 text-sm md:grid-cols-[auto_1fr_auto] md:items-center">
                                <span className={`inline-flex h-7 items-center justify-center rounded border px-2 text-xs ${riskLevelClass(risk.level)}`}>{riskLevelLabel(risk.level)}</span>
                                <div className="min-w-0">
                                  <p className="font-medium text-ink">{risk.title}</p>
                                  <p className="mt-1 text-xs text-ink/50">{risk.detail}</p>
                                </div>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  className="h-8 justify-self-start px-2 text-xs md:justify-self-end"
                                  onClick={() => {
                                    if (risk.resourcePane) {
                                      switchResourcePane(risk.resourcePane)
                                    } else {
                                      switchSection(risk.section)
                                    }
                                  }}
                                >
                                  {risk.actionLabel}
                                </Button>
                              </article>
                            ))}
                          </div>
                        )}
                      </section>

                      <section className="grid gap-4 lg:grid-cols-2">
                        <div className="rounded-md border border-line bg-white">
                          <div className="border-b border-line px-4 py-3 font-semibold text-ink">成员基线</div>
                          <div className="grid gap-2 p-4 text-sm">
                            {[
                              ["所有者", governance.roleCounts.owner],
                              ["管理员", governance.roleCounts.admin],
                              ["编辑者", governance.roleCounts.editor],
                              ["查看者", governance.roleCounts.viewer],
                              ["待接受邀请", overview.invitations.length]
                            ].map(([label, value]) => (
                              <div key={label} className="flex items-center justify-between rounded-md bg-paper px-3 py-2">
                                <span className="text-ink/55">{label}</span>
                                <span className="font-medium text-ink">{value}</span>
                              </div>
                            ))}
                          </div>
                        </div>

                        <div className="rounded-md border border-line bg-white">
                          <div className="border-b border-line px-4 py-3 font-semibold text-ink">资源暴露</div>
                          <div className="grid gap-2 p-4 text-sm">
                            {[
                              ["工作区可见应用", governance.resourceStats.appsWorkspace],
                              ["仅显式授权应用", governance.resourceStats.appsPrivate],
                              ["工作区可见表", governance.resourceStats.tablesWorkspace],
                              ["仅显式授权表", governance.resourceStats.tablesPrivate],
                              ["成员可看仪表盘", governance.resourceStats.dashboardMembers],
                              ["关闭仪表盘", governance.resourceStats.dashboardDisabled],
                              ["可复制页面应用", governance.resourceStats.pageCopyManagers],
                              ["关闭页面复制应用", governance.resourceStats.pageCopyDisabled]
                            ].map(([label, value]) => (
                              <div key={label} className="flex items-center justify-between rounded-md bg-paper px-3 py-2">
                                <span className="text-ink/55">{label}</span>
                                <span className="font-medium text-ink">{value}</span>
                              </div>
                            ))}
                          </div>
                        </div>

                        <div className="rounded-md border border-line bg-white">
                          <div className="border-b border-line px-4 py-3 font-semibold text-ink">数据收口</div>
                          <div className="grid gap-2 p-4 text-sm">
                            {[
                              ["全量记录表", governance.dataStats.recordAll],
                              ["已限制记录表", governance.dataStats.recordRestricted],
                              ["表角色记录覆盖", governance.dataStats.recordRoleOverrides],
                              ["私有视图", governance.dataStats.privateViews],
                              ["角色矩阵字段", governance.dataStats.roleManagedFields],
                              ["私有字段", governance.dataStats.privateFields]
                            ].map(([label, value]) => (
                              <div key={label} className="flex items-center justify-between rounded-md bg-paper px-3 py-2">
                                <span className="text-ink/55">{label}</span>
                                <span className="font-medium text-ink">{value}</span>
                              </div>
                            ))}
                          </div>
                        </div>

                        <div className="rounded-md border border-line bg-white">
                          <div className="border-b border-line px-4 py-3 font-semibold text-ink">风险动作与审计</div>
                          <div className="grid gap-2 p-4 text-sm">
                            {[
                              ["成员可导入表", governance.actionStats.importMembers],
                              ["仅管理者导入表", governance.actionStats.importManagers],
                              ["关闭导入表", governance.actionStats.importDisabled],
                              ["成员可导出表", governance.actionStats.exportMembers],
                              ["仅管理者导出表", governance.actionStats.exportManagers],
                              ["关闭导出表", governance.actionStats.exportDisabled],
                              ["成员可下载附件表", governance.actionStats.downloadMembers],
                              ["仅管理者下载附件表", governance.actionStats.downloadManagers],
                              ["关闭附件下载表", governance.actionStats.downloadDisabled],
                              ["成员可删除记录表", governance.actionStats.deleteMembers],
                              ["仅管理者删除记录表", governance.actionStats.deleteManagers],
                              ["关闭记录删除表", governance.actionStats.deleteDisabled],
                              ["成员可复制表", governance.actionStats.copyMembers],
                              ["仅管理者复制表", governance.actionStats.copyManagers],
                              ["关闭复制表", governance.actionStats.copyDisabled],
                              ["仅管理者自动化表", governance.actionStats.automationManagers],
                              ["关闭自动化表", governance.actionStats.automationDisabled],
                              ["可分享表", governance.actionStats.shareEnabled],
                              ["关闭分享表", governance.actionStats.shareDisabled],
                              ["过期审计", auditRetention?.expiredCount ?? 0]
                            ].map(([label, value]) => (
                              <div key={label} className="flex items-center justify-between rounded-md bg-paper px-3 py-2">
                                <span className="text-ink/55">{label}</span>
                                <span className="font-medium text-ink">{value}</span>
                              </div>
                            ))}
                          </div>
                        </div>
                      </section>
                    </div>
                  ) : null}

                  {activeSection === "audit" ? (
                  <section className="rounded-md border border-line bg-white">
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3">
                      <div className="flex items-center gap-2 font-semibold text-ink">
                        <Activity size={17} className="text-berry" />
                        权限审计
                      </div>
                      <a
                        href={`/api/workspaces/${workspaceId}/permissions/audit?${buildAuditQuery(auditFilters, "csv")}`}
                        className="inline-flex h-9 items-center justify-center gap-2 rounded-md border border-line bg-white px-3 text-sm font-medium text-ink transition hover:border-moss hover:text-moss"
                      >
                        <FileDown size={16} />
                        导出 CSV
                      </a>
                    </div>
                    {auditRetention ? (
                      <div className="grid gap-3 border-b border-line bg-white px-4 py-3 lg:grid-cols-[1fr_auto] lg:items-end">
                        <div className="grid gap-2 text-sm sm:grid-cols-4">
                          <div className="rounded-md bg-paper px-3 py-2">
                            <p className="text-xs text-ink/45">保留策略</p>
                            <p className="mt-1 font-medium text-ink">{auditRetention.retentionDays} 天</p>
                          </div>
                          <div className="rounded-md bg-paper px-3 py-2">
                            <p className="text-xs text-ink/45">审计总数</p>
                            <p className="mt-1 font-medium text-ink">{auditRetention.totalCount}</p>
                          </div>
                          <div className="rounded-md bg-paper px-3 py-2">
                            <p className="text-xs text-ink/45">可清理</p>
                            <p className="mt-1 font-medium text-ink">{auditRetention.expiredCount}</p>
                          </div>
                          <div className="rounded-md bg-paper px-3 py-2">
                            <p className="text-xs text-ink/45">最早记录</p>
                            <p className="mt-1 truncate font-medium text-ink">{auditRetention.oldestCreatedAt ? shortDate(auditRetention.oldestCreatedAt) : "无"}</p>
                          </div>
                        </div>
                        <div className="grid gap-2 sm:grid-cols-[150px_auto_auto]">
                          <Input
                            type="number"
                            min={auditRetention.minRetentionDays}
                            max={auditRetention.maxRetentionDays}
                            value={retentionDaysInput}
                            onChange={(event) => setRetentionDaysInput(event.target.value)}
                            disabled={!canEditPermissions || savingKey === "audit-retention"}
                            aria-label="审计保留天数"
                          />
                          <Button type="button" variant="secondary" disabled={!canEditPermissions || savingKey === "audit-retention"} onClick={() => void loadAuditRetention()}>
                            预览留存
                          </Button>
                          <Button type="button" variant="primary" disabled={!canEditPermissions || savingKey === "audit-retention"} onClick={() => void pruneAuditRetention()}>
                            清理过期
                          </Button>
                        </div>
                      </div>
                    ) : null}
                    <form className="grid gap-2 border-b border-line bg-paper px-4 py-3 md:grid-cols-2 xl:grid-cols-[1fr_1fr_1fr_1fr_1.15fr_1.4fr_auto_auto]" onSubmit={applyAuditFilters}>
                      <Select value={auditFilters.action} onChange={(event) => setAuditFilters((current) => ({ ...current, action: event.target.value }))}>
                        <option value="">全部动作</option>
                        {auditActions.map((action) => (
                          <option key={action.value} value={action.value}>
                            {action.label}
                          </option>
                        ))}
                      </Select>
                      <Select value={auditFilters.actorId} onChange={(event) => setAuditFilters((current) => ({ ...current, actorId: event.target.value }))}>
                        <option value="">全部操作者</option>
                        {(overview.members ?? []).map((member) => (
                          <option key={member.userId} value={member.userId}>
                            {member.user.name || member.user.email}
                          </option>
                        ))}
                      </Select>
                      <Select value={auditFilters.tableId} onChange={(event) => setAuditFilters((current) => ({ ...current, tableId: event.target.value }))}>
                        <option value="">全部表</option>
                        {overview.preview.tables.map((table) => (
                          <option key={table.id} value={table.id}>
                            {table.name}
                          </option>
                        ))}
                      </Select>
                      <Select value={auditFilters.resourceType} onChange={(event) => setAuditFilters((current) => ({ ...current, resourceType: event.target.value }))}>
                        <option value="">全部资源</option>
                        {auditResourceTypes.map((resourceType) => (
                          <option key={resourceType.value} value={resourceType.value}>
                            {resourceType.label}
                          </option>
                        ))}
                      </Select>
                      <Input placeholder="资源 ID" value={auditFilters.resourceId} onChange={(event) => setAuditFilters((current) => ({ ...current, resourceId: event.target.value }))} />
                      <Input placeholder="搜索邮箱、表名或变更内容" value={auditFilters.q} onChange={(event) => setAuditFilters((current) => ({ ...current, q: event.target.value }))} />
                      <Button type="submit" variant="secondary" disabled={auditLoading}>
                        查询
                      </Button>
                      <Button type="button" variant="ghost" onClick={resetAuditFilters} disabled={auditLoading}>
                        重置
                      </Button>
                    </form>
                    {activeAuditFilterBadges.length ? (
                      <div className="flex flex-wrap items-center gap-2 border-b border-line bg-white px-4 py-2 text-xs">
                        <span className="font-medium text-ink/55">当前筛选</span>
                        {activeAuditFilterBadges.map((filter) => (
                          <button
                            key={filter.key}
                            type="button"
                            className="inline-flex h-7 max-w-full items-center gap-1 rounded border border-line bg-paper px-2 text-left text-ink/65 transition hover:border-moss hover:text-moss disabled:cursor-not-allowed disabled:opacity-60"
                            onClick={() => clearAuditFilter(filter.key)}
                            disabled={auditLoading}
                            title={`移除${filter.label}筛选`}
                          >
                            <span className="shrink-0 text-ink/40">{filter.label}</span>
                            <span className="truncate">{filter.value}</span>
                            <X size={12} className="shrink-0" />
                          </button>
                        ))}
                        <Button type="button" variant="ghost" className="h-7 px-2 text-xs" onClick={resetAuditFilters} disabled={auditLoading}>
                          清空筛选
                        </Button>
                      </div>
                    ) : null}
                    <div className="divide-y divide-line">
                      {auditLoading ? <p className="px-4 py-6 text-sm text-ink/45">正在加载审计记录...</p> : null}
                      {!auditLoading && auditItems.length === 0 ? <p className="px-4 py-6 text-sm text-ink/45">暂无匹配的权限审计记录</p> : null}
                      {!auditLoading && auditItems.map((activity) => {
                        const detail = auditDetail(activity, overview)
                        const diffs = auditDiffs(activity)
                        const resourceTarget = auditResourceTarget(activity)
                        return (
                          <article key={activity.id} className="grid gap-2 px-4 py-3 text-sm md:grid-cols-[1fr_auto]">
                            <div className="min-w-0">
                              <p className="font-medium text-ink">{auditActionLabel(activity.action)}</p>
                              {detail ? <p className="mt-1 truncate text-xs text-ink/50">{detail}</p> : null}
                              <p className="mt-1 truncate text-xs text-ink/40">
                                {auditResourceTypeLabel(activity.resourceType)}
                                {activity.resourceId ? ` · ${activity.resourceId}` : ""}
                              </p>
                              {diffs.length ? (
                                <div className="mt-2 space-y-1 rounded border border-line bg-paper px-2 py-1.5 text-xs text-ink/55">
                                  {diffs.slice(0, 5).map((diff) => (
                                    <p key={diff.key} className="truncate">
                                      <span className="font-medium text-ink/65">{diff.label}</span>
                                      <span className="mx-1 text-ink/35">从</span>
                                      <span>{diff.before}</span>
                                      <span className="mx-1 text-ink/35">改为</span>
                                      <span>{diff.after}</span>
                                    </p>
                                  ))}
                                  {diffs.length > 5 ? <p className="text-ink/35">另有 {diffs.length - 5} 项变更</p> : null}
                                </div>
                              ) : null}
                              <p className="mt-1 truncate text-xs text-ink/40">{activity.actor.name || activity.actor.email}</p>
                            </div>
                            <div className="flex flex-wrap items-center gap-2 md:flex-col md:items-end">
                              <span className="text-xs text-ink/40 md:text-right">{shortDate(activity.createdAt)}</span>
                              {resourceTarget ? (
                                <Button
                                  type="button"
                                  variant="ghost"
                                  className="h-8 px-2 text-xs"
                                  icon={<Search size={14} />}
                                  onClick={() => navigateAuditResource(activity)}
                                >
                                  定位
                                </Button>
                              ) : null}
                              {canEditPermissions && canRollbackAudit(activity) ? (
                                <Button
                                  type="button"
                                  variant="ghost"
                                  className="h-8 px-2 text-xs"
                                  icon={<Undo2 size={14} />}
                                  disabled={savingKey === `audit-rollback-${activity.id}`}
                                  onClick={() => void rollbackPermissionAudit(activity)}
                                >
                                  回滚
                                </Button>
                              ) : null}
                            </div>
                          </article>
                        )
                      })}
                    </div>
                  </section>
                  ) : null}
                </div>
              ) : null}
            </div>
          </div>
        </div>
      </section>
    </AppShell>
  )
}
