import { Prisma } from "@prisma/client"
import { z } from "zod"
import { badRequest, notFound } from "@/server/common/errors"
import { jsonObject } from "@/server/common/json"
import { prisma } from "@/server/db/prisma"
import { requirePermission } from "@/server/permissions/policy"
import { createPermissionActivity } from "@/server/modules/permissions/permission-audit"

const permissionTemplateIds = ["workspaceViewer", "workspaceEditor", "workspaceAdmin", "appViewer", "appManager", "tableViewer", "tableEditor", "tableManager"] as const
const appTemplateIds = ["appViewer", "appManager"] as const
const tableTemplateIds = ["tableViewer", "tableEditor", "tableManager"] as const

type PermissionTemplateId = (typeof permissionTemplateIds)[number]
type WorkspaceTemplateRole = "admin" | "editor" | "viewer"
type AppTemplateRole = "manager" | "editor" | "viewer"
type TableTemplateRole = "manager" | "editor" | "viewer"
type MemberRoleChange = { id: string; name: string; beforeRole: string | null; afterRole: string | null }
type PermissionTemplateDefinition = {
  id: PermissionTemplateId
  name: string
  description: string
  scope: "workspace" | "app" | "table"
  workspaceRole: WorkspaceTemplateRole
  appRole?: AppTemplateRole
  tableRole?: TableTemplateRole
}

const permissionTemplates: PermissionTemplateDefinition[] = [
  {
    id: "workspaceViewer",
    name: "工作区只读",
    description: "查看公开工作区资源，清理该成员的显式应用和表例外授权。",
    scope: "workspace",
    workspaceRole: "viewer"
  },
  {
    id: "workspaceEditor",
    name: "工作区协作者",
    description: "编辑工作区可见表的数据，清理该成员的显式应用和表例外授权。",
    scope: "workspace",
    workspaceRole: "editor"
  },
  {
    id: "workspaceAdmin",
    name: "工作区管理员",
    description: "管理工作区内资源和成员，清理冗余的显式应用和表例外授权。",
    scope: "workspace",
    workspaceRole: "admin"
  },
  {
    id: "appViewer",
    name: "限定应用查看者",
    description: "收敛为工作区查看者，仅保留目标应用查看授权。",
    scope: "app",
    workspaceRole: "viewer",
    appRole: "viewer"
  },
  {
    id: "appManager",
    name: "限定应用管理者",
    description: "收敛为工作区查看者，仅保留目标应用管理授权。",
    scope: "app",
    workspaceRole: "viewer",
    appRole: "manager"
  },
  {
    id: "tableViewer",
    name: "限定表查看者",
    description: "收敛为工作区查看者，仅保留目标表查看授权。",
    scope: "table",
    workspaceRole: "viewer",
    tableRole: "viewer"
  },
  {
    id: "tableEditor",
    name: "限定表数据编辑者",
    description: "收敛为工作区查看者，仅保留目标表编辑授权。",
    scope: "table",
    workspaceRole: "viewer",
    tableRole: "editor"
  },
  {
    id: "tableManager",
    name: "限定表管理者",
    description: "收敛为工作区查看者，仅保留目标表管理授权。",
    scope: "table",
    workspaceRole: "viewer",
    tableRole: "manager"
  }
]

export const permissionTemplateSchema = z
  .object({
    userId: z.string().min(1),
    templateId: z.enum(permissionTemplateIds),
    appId: z.string().min(1).optional(),
    tableId: z.string().min(1).optional(),
    dryRun: z.boolean().default(true)
  })
  .superRefine((input, context) => {
    if (appTemplateIds.includes(input.templateId as (typeof appTemplateIds)[number]) && !input.appId) {
      context.addIssue({ code: "custom", path: ["appId"], message: "应用权限预设需要选择目标应用" })
    }
    if (tableTemplateIds.includes(input.templateId as (typeof tableTemplateIds)[number]) && !input.tableId) {
      context.addIssue({ code: "custom", path: ["tableId"], message: "表权限预设需要选择目标表" })
    }
  })

export type PermissionTemplateInput = z.infer<typeof permissionTemplateSchema>

function templateDefinition(templateId: PermissionTemplateId) {
  const template = permissionTemplates.find((item) => item.id === templateId)
  if (!template) throw badRequest("不支持的权限预设")
  return template
}

function roleChange(beforeRole: string | null, afterRole: string | null) {
  return beforeRole !== afterRole
}

function templateTargetLabel(input: { app?: { name: string } | null; table?: { name: string } | null }) {
  return input.app?.name ?? input.table?.name ?? null
}

export function listPermissionTemplates() {
  return { templates: permissionTemplates }
}

async function buildPermissionTemplatePlan(actorId: string, workspaceId: string, input: PermissionTemplateInput) {
  await requirePermission(actorId, workspaceId, "manage")
  const template = templateDefinition(input.templateId)
  const workspace = await prisma.workspace.findFirst({
    where: { id: workspaceId, deletedAt: null },
    select: {
      id: true,
      name: true,
      ownerId: true,
      members: {
        where: { userId: input.userId },
        include: { user: { select: { id: true, email: true, name: true, avatarUrl: true } } }
      },
      apps: {
        where: { deletedAt: null },
        orderBy: { sortOrder: "asc" },
        select: {
          id: true,
          name: true,
          members: { where: { userId: input.userId }, select: { role: true } }
        }
      },
      bases: {
        where: { deletedAt: null },
        orderBy: { sortOrder: "asc" },
        select: {
          tables: {
            where: { deletedAt: null },
            orderBy: { sortOrder: "asc" },
            select: {
              id: true,
              name: true,
              members: { where: { userId: input.userId }, select: { role: true } }
            }
          }
        }
      }
    }
  })
  if (!workspace) throw notFound("工作区不存在")
  const member = workspace.members[0]
  if (!member) throw badRequest("该用户不是当前工作区成员")
  if (member.role === "owner" || member.userId === workspace.ownerId) throw badRequest("不能对工作区所有者应用权限预设")
  if (actorId === input.userId && member.role !== template.workspaceRole) {
    throw badRequest("调整自己的工作区角色请使用角色下拉框")
  }

  const apps = workspace.apps
  const tables = workspace.bases.flatMap((base) => base.tables)
  const targetApp = input.appId ? apps.find((app) => app.id === input.appId) : null
  const targetTable = input.tableId ? tables.find((table) => table.id === input.tableId) : null
  if (template.scope === "app" && !targetApp) throw badRequest("目标应用不属于当前工作区")
  if (template.scope === "table" && !targetTable) throw badRequest("目标表不属于当前工作区")

  const appRoleMap = new Map<string, string | null>()
  const tableRoleMap = new Map<string, string | null>()
  for (const app of apps) {
    const role = app.members[0]?.role ?? null
    if (role) appRoleMap.set(app.id, null)
  }
  for (const table of tables) {
    const role = table.members[0]?.role ?? null
    if (role) tableRoleMap.set(table.id, null)
  }
  if (targetApp && template.appRole) appRoleMap.set(targetApp.id, template.appRole)
  if (targetTable && template.tableRole) tableRoleMap.set(targetTable.id, template.tableRole)

  const appChanges: MemberRoleChange[] = apps
    .map((app) => ({
      id: app.id,
      name: app.name,
      beforeRole: app.members[0]?.role ?? null,
      afterRole: appRoleMap.has(app.id) ? appRoleMap.get(app.id) ?? null : app.members[0]?.role ?? null
    }))
    .filter((change) => roleChange(change.beforeRole, change.afterRole))
  const tableChanges: MemberRoleChange[] = tables
    .map((table) => ({
      id: table.id,
      name: table.name,
      beforeRole: table.members[0]?.role ?? null,
      afterRole: tableRoleMap.has(table.id) ? tableRoleMap.get(table.id) ?? null : table.members[0]?.role ?? null
    }))
    .filter((change) => roleChange(change.beforeRole, change.afterRole))
  const warnings = [
    "预设会先收敛该成员已有的显式应用和表例外授权，再写入模板目标授权。",
    "字段查看、字段编辑和记录范围仍由目标表的角色矩阵与记录规则决定，预设不会修改表级全局策略。"
  ]
  if (template.scope === "workspace") warnings.push("工作区预设会清理显式应用和表授权，减少叠加来源。")

  return {
    template,
    target: {
      appId: targetApp?.id ?? null,
      appName: targetApp?.name ?? null,
      tableId: targetTable?.id ?? null,
      tableName: targetTable?.name ?? null,
      label: templateTargetLabel({ app: targetApp, table: targetTable })
    },
    member: {
      userId: member.userId,
      email: member.user.email,
      name: member.user.name,
      beforeWorkspaceRole: member.role,
      afterWorkspaceRole: template.workspaceRole
    },
    changes: {
      workspaceRoleChanged: member.role !== template.workspaceRole,
      appRoles: appChanges,
      tableRoles: tableChanges
    },
    summary: {
      appRolesChanged: appChanges.length,
      tableRolesChanged: tableChanges.length,
      explicitRolesRemoved: appChanges.filter((change) => change.afterRole === null).length + tableChanges.filter((change) => change.afterRole === null).length
    },
    warnings
  }
}

async function assertManagerInvariants(tx: Prisma.TransactionClient, plan: Awaited<ReturnType<typeof buildPermissionTemplatePlan>>) {
  for (const change of plan.changes.appRoles) {
    if (change.beforeRole !== "manager" || change.afterRole === "manager") continue
    const managerCount = await tx.appMember.count({ where: { appId: change.id, role: "manager" } })
    if (managerCount <= 1) throw badRequest(`应用至少需要一名管理者：${change.name}`)
  }
  for (const change of plan.changes.tableRoles) {
    if (change.beforeRole !== "manager" || change.afterRole === "manager") continue
    const managerCount = await tx.tableMember.count({ where: { tableId: change.id, role: "manager" } })
    if (managerCount <= 1) throw badRequest(`表至少需要一名管理者：${change.name}`)
  }
}

async function applyWorkspaceRoleChange(tx: Prisma.TransactionClient, workspaceId: string, actorId: string, plan: Awaited<ReturnType<typeof buildPermissionTemplatePlan>>) {
  if (!plan.changes.workspaceRoleChanged) return
  await tx.workspaceMember.update({
    where: { workspaceId_userId: { workspaceId, userId: plan.member.userId } },
    data: { role: plan.member.afterWorkspaceRole }
  })
  await createPermissionActivity(tx, {
    workspaceId,
    actorId,
    action: "member.upserted",
    payload: jsonObject({
      memberUserId: plan.member.userId,
      email: plan.member.email,
      role: plan.member.afterWorkspaceRole,
      templateId: plan.template.id,
      templateName: plan.template.name,
      before: { role: plan.member.beforeWorkspaceRole },
      after: { role: plan.member.afterWorkspaceRole }
    })
  })
}

async function applyAppRoleChanges(tx: Prisma.TransactionClient, workspaceId: string, actorId: string, plan: Awaited<ReturnType<typeof buildPermissionTemplatePlan>>) {
  for (const change of plan.changes.appRoles) {
    if (change.afterRole) {
      await tx.appMember.upsert({
        where: { appId_userId: { appId: change.id, userId: plan.member.userId } },
        update: { role: change.afterRole },
        create: { appId: change.id, userId: plan.member.userId, role: change.afterRole }
      })
      await createPermissionActivity(tx, {
        workspaceId,
        actorId,
        action: "app.member.upserted",
        payload: jsonObject({
          appId: change.id,
          memberUserId: plan.member.userId,
          email: plan.member.email,
          role: change.afterRole,
          templateId: plan.template.id,
          templateName: plan.template.name,
          before: change.beforeRole ? { role: change.beforeRole } : null,
          after: { role: change.afterRole }
        })
      })
      continue
    }
    await tx.appMember.delete({
      where: { appId_userId: { appId: change.id, userId: plan.member.userId } }
    })
    await createPermissionActivity(tx, {
      workspaceId,
      actorId,
      action: "app.member.removed",
      payload: jsonObject({
        appId: change.id,
        memberUserId: plan.member.userId,
        email: plan.member.email,
        role: change.beforeRole,
        templateId: plan.template.id,
        templateName: plan.template.name,
        before: { role: change.beforeRole },
        after: null
      })
    })
  }
}

async function applyTableRoleChanges(tx: Prisma.TransactionClient, workspaceId: string, actorId: string, plan: Awaited<ReturnType<typeof buildPermissionTemplatePlan>>) {
  for (const change of plan.changes.tableRoles) {
    if (change.afterRole) {
      await tx.tableMember.upsert({
        where: { tableId_userId: { tableId: change.id, userId: plan.member.userId } },
        update: { role: change.afterRole },
        create: { tableId: change.id, userId: plan.member.userId, role: change.afterRole }
      })
      await createPermissionActivity(tx, {
        workspaceId,
        tableId: change.id,
        actorId,
        action: "table.member.upserted",
        payload: jsonObject({
          tableId: change.id,
          memberUserId: plan.member.userId,
          email: plan.member.email,
          role: change.afterRole,
          templateId: plan.template.id,
          templateName: plan.template.name,
          before: change.beforeRole ? { role: change.beforeRole } : null,
          after: { role: change.afterRole }
        })
      })
      continue
    }
    await tx.tableMember.delete({
      where: { tableId_userId: { tableId: change.id, userId: plan.member.userId } }
    })
    await createPermissionActivity(tx, {
      workspaceId,
      tableId: change.id,
      actorId,
      action: "table.member.removed",
      payload: jsonObject({
        tableId: change.id,
        memberUserId: plan.member.userId,
        email: plan.member.email,
        role: change.beforeRole,
        templateId: plan.template.id,
        templateName: plan.template.name,
        before: { role: change.beforeRole },
        after: null
      })
    })
  }
}

export async function previewPermissionTemplate(actorId: string, workspaceId: string, input: PermissionTemplateInput) {
  return { plan: await buildPermissionTemplatePlan(actorId, workspaceId, input) }
}

export async function applyPermissionTemplate(actorId: string, workspaceId: string, input: PermissionTemplateInput) {
  const plan = await buildPermissionTemplatePlan(actorId, workspaceId, input)
  await prisma.$transaction(async (tx) => {
    await assertManagerInvariants(tx, plan)
    await applyWorkspaceRoleChange(tx, workspaceId, actorId, plan)
    await applyAppRoleChanges(tx, workspaceId, actorId, plan)
    await applyTableRoleChanges(tx, workspaceId, actorId, plan)
  })
  return { ok: true, plan }
}
