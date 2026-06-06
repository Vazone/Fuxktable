import { z } from "zod"
import { Prisma } from "@prisma/client"
import { nameSchema, optionalIconSchema } from "@/server/common/schemas"
import { badRequest, forbidden, notFound } from "@/server/common/errors"
import { jsonObject } from "@/server/common/json"
import { prisma } from "@/server/db/prisma"
import { can, getMembership, requirePermission } from "@/server/permissions/policy"
import { wouldLeaveWithoutManager } from "@/server/modules/members/manager-guard"
import { createPermissionActivity } from "@/server/modules/permissions/permission-audit"
import { visibleTableWhere } from "@/server/modules/tables/table-permissions"
import { visibleViewWhere } from "@/server/modules/views/view-permissions"

const appBlockTypes = ["summary", "tableList", "quickLinks", "dashboard", "recordList", "formLinks", "activity", "workflowInbox", "text"] as const
const appBlockWidths = ["full", "half", "third"] as const
const appMemberRoles = ["manager", "editor", "viewer"] as const
const appPageTemplates = ["overview", "records", "workflow", "blank"] as const
type AppAction = "read" | "manage" | "copy"
type AppEffectiveAction = AppAction | "dashboard"

export const createAppSchema = z.object({
  workspaceId: z.string().min(1),
  baseId: z.string().min(1).optional().nullable(),
  name: nameSchema,
  icon: optionalIconSchema.default("A"),
  color: z.string().trim().max(40).optional().nullable(),
  description: z.string().trim().max(500).optional().nullable()
})

export const createAppPageSchema = z.object({
  name: nameSchema,
  icon: optionalIconSchema.default("页"),
  template: z.enum(appPageTemplates).default("overview")
})

export const updateAppPageSchema = z.object({
  name: nameSchema.optional(),
  icon: optionalIconSchema.optional(),
  sortOrder: z.number().int().optional()
})

export const duplicateAppPageSchema = z.object({
  name: nameSchema.optional(),
  icon: optionalIconSchema.optional()
})

export const createAppPageBlockSchema = z.object({
  type: z.enum(appBlockTypes),
  title: z.string().trim().max(120).optional().nullable(),
  config: z.record(z.unknown()).default({})
})

export const updateAppPageBlockSchema = z.object({
  title: z.string().trim().max(120).optional().nullable(),
  config: z.record(z.unknown()).optional(),
  sortOrder: z.number().int().optional()
})

export const updateAppAccessSchema = z
  .object({
    visibility: z.enum(["workspace", "private"]).optional(),
    dashboardPolicy: z.enum(["members", "managers", "disabled"]).optional(),
    pageCopyPolicy: z.enum(["managers", "disabled"]).optional()
  })
  .refine((input) => input.visibility !== undefined || input.dashboardPolicy !== undefined || input.pageCopyPolicy !== undefined, "visibility, dashboardPolicy or pageCopyPolicy is required")

export const upsertAppMemberSchema = z.object({
  email: z.string().trim().email().transform((value) => value.toLocaleLowerCase()),
  role: z.enum(appMemberRoles).default("viewer")
})

export const removeAppMemberSchema = z
  .object({
    email: z.string().trim().email().transform((value) => value.toLocaleLowerCase()).optional(),
    userId: z.string().min(1).optional()
  })
  .refine((input) => Boolean(input.email || input.userId), "email or userId is required")

function appInclude(userId: string, tableWhere: Prisma.DataTableWhereInput = { deletedAt: null }) {
  return {
    base: {
      include: {
        tables: {
          where: tableWhere,
          orderBy: { sortOrder: "asc" },
          include: {
            views: {
              where: visibleViewWhere(userId),
              orderBy: { sortOrder: "asc" },
              select: {
                id: true,
                name: true,
                type: true,
                visibility: true,
                tableId: true,
                config: true,
                formShares: {
                  where: { deletedAt: null },
                  select: { token: true, enabled: true, title: true, submitLabel: true }
                }
              }
            }
          }
        }
      }
    },
    pages: {
      where: { deletedAt: null },
      orderBy: { sortOrder: "asc" },
      include: {
        blocks: {
          orderBy: { sortOrder: "asc" }
        }
      }
    },
    members: {
      orderBy: { createdAt: "asc" },
      include: { user: { select: { id: true, email: true, name: true, avatarUrl: true } } }
    }
  } satisfies Prisma.BusinessAppInclude
}

function isWorkspaceAppManager(role: string) {
  return role === "owner" || role === "admin"
}

function dashboardPolicyAllows(policy: string | null | undefined, managesApp: boolean) {
  const value = policy ?? "members"
  if (value === "disabled") return false
  if (value === "managers") return managesApp
  return true
}

function pageCopyPolicyAllows(policy: string | null | undefined, managesApp: boolean) {
  const value = policy ?? "managers"
  if (value === "disabled") return false
  return managesApp
}

function effectiveAppActions(input: { workspaceRole: string; appVisibility: string; appRole?: string | null; dashboardPolicy?: string | null; pageCopyPolicy?: string | null }): AppEffectiveAction[] {
  const actions = new Set<AppEffectiveAction>()
  const managesApp = isWorkspaceAppManager(input.workspaceRole) || input.appRole === "manager"
  if (isWorkspaceAppManager(input.workspaceRole)) {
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
  if (actions.has("read") && dashboardPolicyAllows(input.dashboardPolicy, managesApp)) actions.add("dashboard")
  if (pageCopyPolicyAllows(input.pageCopyPolicy, managesApp)) actions.add("copy")
  return [...actions]
}

async function visibleAppWhere(userId: string, workspaceId: string) {
  const membership = await getMembership(userId, workspaceId)
  if (!membership || !can(membership.role, "read")) throw forbidden()
  if (isWorkspaceAppManager(membership.role)) return { workspaceId, deletedAt: null }
  return {
    workspaceId,
    deletedAt: null,
    OR: [{ visibility: "workspace" }, { members: { some: { userId } } }]
  }
}

export async function requireAppPermission(userId: string, appId: string, action: AppAction) {
  const app = await prisma.businessApp.findFirst({
    where: { id: appId, deletedAt: null },
    include: {
      base: true,
      members: { where: { userId } }
    }
  })
  if (!app || app.base?.deletedAt) throw notFound("App not found")
  const membership = await getMembership(userId, app.workspaceId)
  if (!membership || !can(membership.role, "read")) throw forbidden()
  const appRole = app.members[0]?.role
  if (effectiveAppActions({ workspaceRole: membership.role, appVisibility: app.visibility, appRole, dashboardPolicy: app.dashboardPolicy, pageCopyPolicy: app.pageCopyPolicy }).includes(action)) return app
  throw forbidden()
}

export async function requireAppDashboardPermission(userId: string, appId: string) {
  const app = await requireAppPermission(userId, appId, "read")
  const membership = await getMembership(userId, app.workspaceId)
  if (!membership) throw forbidden()
  const appMember = await prisma.appMember.findUnique({ where: { appId_userId: { appId, userId } } })
  if (!effectiveAppActions({ workspaceRole: membership.role, appVisibility: app.visibility, appRole: appMember?.role, dashboardPolicy: app.dashboardPolicy, pageCopyPolicy: app.pageCopyPolicy }).includes("dashboard")) {
    throw forbidden()
  }
  return app
}

function needsWorkflowInbox(appName: string, tables: Array<{ name: string }>) {
  return /审批|approval/i.test(appName) || tables.some((table) => /审批|approval/i.test(table.name))
}

function tableLinksFromBase(base?: {
  id: string
  tables: Array<{
    id: string
    name: string
    icon: string | null
    views: Array<{
      id: string
      name?: string
      type: string
      formShares?: Array<{ token: string; enabled: boolean; title: string | null; submitLabel: string | null }>
    }>
    _count?: { records: number }
  }>
}) {
  return (base?.tables ?? []).map((table) => ({
    tableId: table.id,
    name: table.name,
    icon: table.icon,
    recordCount: table._count?.records ?? 0,
    viewId: table.views[0]?.id,
    viewType: table.views[0]?.type ?? "grid",
    views: table.views.map((view) => ({
      id: view.id,
      name: view.name ?? view.type,
      type: view.type,
      formShare: view.formShares?.find((share) => share.enabled) ?? null
    }))
  }))
}

function stringConfig(config: Record<string, unknown> | undefined, key: string, fallback = "") {
  const value = config?.[key]
  return typeof value === "string" ? value.trim().slice(0, 1000) : fallback
}

function numberConfig(config: Record<string, unknown> | undefined, key: string, fallback: number, min: number, max: number) {
  const value = Number(config?.[key])
  return Number.isFinite(value) ? Math.min(Math.max(Math.floor(value), min), max) : fallback
}

function blockWidthConfig(config: Record<string, unknown> | undefined) {
  const width = config?.width
  return appBlockWidths.find((item) => item === width) ?? "full"
}

function withBlockLayoutConfig(config: Record<string, unknown> | undefined, normalized: Record<string, unknown>): Prisma.InputJsonObject {
  return {
    ...normalized,
    width: blockWidthConfig(config)
  } as Prisma.InputJsonObject
}

function asConfigObject(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {}
}

function recordListConfig(config: Record<string, unknown> | undefined, tables: ReturnType<typeof tableLinksFromBase>) {
  const tableId = typeof config?.tableId === "string" ? config.tableId : undefined
  const table = tables.find((item) => item.tableId === tableId) ?? tables[0]
  if (!table) return { limit: numberConfig(config, "limit", 5, 1, 20) }
  const viewId = typeof config?.viewId === "string" ? config.viewId : undefined
  const view = table.views.find((item) => item.id === viewId) ?? table.views[0]
  return {
    tableId: table.tableId,
    tableName: table.name,
    tableIcon: table.icon,
    viewId: view?.id ?? table.viewId,
    viewName: view?.name ?? table.viewType ?? "默认视图",
    viewType: view?.type ?? table.viewType ?? "grid",
    limit: numberConfig(config, "limit", 5, 1, 20)
  }
}

function formLinksFromTables(tables: ReturnType<typeof tableLinksFromBase>, config: Record<string, unknown> | undefined) {
  const tableId = typeof config?.tableId === "string" ? config.tableId : undefined
  const sourceTables = tableId ? tables.filter((table) => table.tableId === tableId) : tables
  return sourceTables.flatMap((table) =>
    table.views
      .filter((view) => view.type === "form")
      .map((view) => {
        const share = view.formShare
        return {
          tableId: table.tableId,
          tableName: table.name,
          tableIcon: table.icon,
          viewId: view.id,
          viewName: view.name,
          title: share?.title ?? `${table.name}表单`,
          href: share?.token ? `/forms/${share.token}` : `/tables/${table.tableId}/views/${view.id}`,
          visibility: share?.token ? "public" : "internal",
          submitLabel: share?.submitLabel ?? "填写"
        }
      })
  )
}

function formLinksConfig(config: Record<string, unknown> | undefined, tables: ReturnType<typeof tableLinksFromBase>) {
  const limit = numberConfig(config, "limit", 6, 1, 12)
  return {
    limit,
    forms: formLinksFromTables(tables, config).slice(0, limit)
  }
}

function hasFormLinks(tables: ReturnType<typeof tableLinksFromBase>) {
  return formLinksFromTables(tables, undefined).length > 0
}

function normalizeBlockConfig(
  type: (typeof appBlockTypes)[number],
  config: Record<string, unknown> | undefined,
  context: { workspaceId: string; description?: string | null; tables: ReturnType<typeof tableLinksFromBase> }
): Prisma.InputJsonObject {
  if (type === "summary") {
    const outcomes = Array.isArray(config?.outcomes) ? config.outcomes.filter((item): item is string => typeof item === "string").slice(0, 6) : ["统一入口", "沉淀数据", "追踪流程"]
    return withBlockLayoutConfig(config, {
      description: stringConfig(config, "description", context.description ?? "把业务流程沉淀为结构化数据和协同入口。"),
      outcomes,
      tableCount: context.tables.length
    })
  }
  if (type === "tableList") return withBlockLayoutConfig(config, { tables: context.tables })
  if (type === "quickLinks") {
    const links = Array.isArray(config?.links)
      ? config.links
          .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === "object" && !Array.isArray(item)))
          .map((item) => ({ label: String(item.label ?? "入口").slice(0, 80), href: String(item.href ?? "#").slice(0, 500) }))
          .filter((item) => item.href !== "#")
          .slice(0, 12)
      : context.tables.slice(0, 4).map((table) => ({
          label: table.name,
          href: table.viewId ? `/tables/${table.tableId}/views/${table.viewId}` : "#"
        }))
    return withBlockLayoutConfig(config, { links })
  }
  if (type === "dashboard") return withBlockLayoutConfig(config, { limit: numberConfig(config, "limit", 6, 1, 12) })
  if (type === "recordList") return withBlockLayoutConfig(config, recordListConfig(config, context.tables))
  if (type === "formLinks") return withBlockLayoutConfig(config, formLinksConfig(config, context.tables))
  if (type === "workflowInbox") return withBlockLayoutConfig(config, { limit: numberConfig(config, "limit", 8, 1, 50) })
  if (type === "activity") return withBlockLayoutConfig(config, { workspaceId: context.workspaceId })
  return withBlockLayoutConfig(config, { body: stringConfig(config, "body", "") })
}

function defaultPageBlocks({
  pageId,
  template,
  context
}: {
  pageId: string
  template: (typeof appPageTemplates)[number]
  context: { workspaceId: string; description?: string | null; tables: ReturnType<typeof tableLinksFromBase> }
}) {
  const blocks: Prisma.AppPageBlockCreateManyInput[] = []
  const add = (type: (typeof appBlockTypes)[number], title: string, sortOrder: number, config: Record<string, unknown> = {}) => {
    blocks.push({
      pageId,
      type,
      title,
      config: normalizeBlockConfig(type, config, context),
      sortOrder
    })
  }

  if (template === "blank") return blocks

  if (template === "overview") {
    add("summary", "业务目标", 1000)
    add("dashboard", "业务概览", 2000, { limit: 6 })
    add("tableList", "业务数据", 3000)
    if (hasFormLinks(context.tables)) add("formLinks", "表单入口", 3500, { limit: 6 })
    if (context.tables[0]?.tableId) add("recordList", "最近记录", 4000, { tableId: context.tables[0].tableId, viewId: context.tables[0].viewId, limit: 5 })
    return blocks
  }

  if (template === "records") {
    if (context.tables[0]?.tableId) add("recordList", "记录列表", 1000, { tableId: context.tables[0].tableId, viewId: context.tables[0].viewId, limit: 10 })
    add("tableList", "业务数据", 2000)
    if (hasFormLinks(context.tables)) add("formLinks", "表单入口", 2500, { limit: 6 })
    add("quickLinks", "常用入口", 3000)
    return blocks
  }

  add("workflowInbox", "待审批", 1000, { limit: 8 })
  if (context.tables[0]?.tableId) add("recordList", "相关记录", 2000, { tableId: context.tables[0].tableId, viewId: context.tables[0].viewId, limit: 8 })
  add("activity", "最近动态", 3000)
  return blocks
}

async function getPageWithApp(pageId: string) {
  const page = await prisma.appPage.findFirst({
    where: { id: pageId, deletedAt: null },
    include: {
      app: {
        include: { base: true }
      }
    }
  })
  if (!page || page.app.deletedAt || page.app.base?.deletedAt) throw notFound("App page not found")
  return page
}

async function getBlockWithPage(blockId: string) {
  const block = await prisma.appPageBlock.findUnique({
    where: { id: blockId },
    include: {
      page: {
        include: {
          app: {
            include: { base: true }
          }
        }
      }
    }
  })
  if (!block || block.page.deletedAt || block.page.app.deletedAt || block.page.app.base?.deletedAt) throw notFound("App block not found")
  return block
}

async function tableLinksForApp(userId: string, app: { baseId: string | null; workspaceId: string }) {
  if (!app.baseId) return []
  const tableWhere = await visibleTableWhere(userId, app.workspaceId)
  const tables = await prisma.dataTable.findMany({
    where: { ...tableWhere, baseId: app.baseId },
    orderBy: { sortOrder: "asc" },
    include: {
      views: {
        where: visibleViewWhere(userId),
        orderBy: { sortOrder: "asc" },
        select: {
          id: true,
          name: true,
          type: true,
          visibility: true,
          formShares: {
            where: { deletedAt: null },
            select: { token: true, enabled: true, title: true, submitLabel: true }
          }
        }
      },
      _count: { select: { records: true } }
    }
  })
  return tableLinksFromBase({ id: app.baseId, tables })
}

export async function listWorkspaceApps(userId: string, workspaceId: string) {
  const tableWhere = await visibleTableWhere(userId, workspaceId)
  const apps = await prisma.businessApp.findMany({
    where: await visibleAppWhere(userId, workspaceId),
    include: appInclude(userId, tableWhere),
    orderBy: { sortOrder: "asc" }
  })
  return { apps }
}

export async function getApp(userId: string, appId: string) {
  const permissionApp = await requireAppPermission(userId, appId, "read")
  const tableWhere = await visibleTableWhere(userId, permissionApp.workspaceId)
  const app = await prisma.businessApp.findFirst({
    where: { id: appId, deletedAt: null },
    include: appInclude(userId, tableWhere)
  })
  if (!app || app.base?.deletedAt) throw notFound("App not found")
  const membership = await getMembership(userId, app.workspaceId)
  const appRole = app.members.find((member) => member.userId === userId)?.role ?? null
  return {
    ...app,
    currentUserActions: effectiveAppActions({
      workspaceRole: membership?.role ?? "",
      appVisibility: app.visibility,
      appRole,
      dashboardPolicy: app.dashboardPolicy,
      pageCopyPolicy: app.pageCopyPolicy
    })
  }
}

export async function createApp(userId: string, input: z.infer<typeof createAppSchema>) {
  await requirePermission(userId, input.workspaceId, "manage")
  const count = await prisma.businessApp.count({ where: { workspaceId: input.workspaceId, deletedAt: null } })
  return prisma.$transaction(async (tx) => {
    const app = await tx.businessApp.create({
      data: {
        workspaceId: input.workspaceId,
        baseId: input.baseId ?? null,
        name: input.name,
        icon: input.icon,
        color: input.color ?? "moss",
        description: input.description ?? null,
        visibility: "workspace",
        sortOrder: (count + 1) * 1000,
        createdById: userId
      }
    })
    const page = await tx.appPage.create({
      data: {
        appId: app.id,
        name: "业务首页",
        icon: "首",
        sortOrder: 1000,
        createdById: userId
      }
    })
    const tables = input.baseId
      ? await tx.dataTable.findMany({
          where: { baseId: input.baseId, deletedAt: null },
          orderBy: { sortOrder: "asc" },
          include: {
            views: {
              where: { deletedAt: null },
              orderBy: { sortOrder: "asc" },
              select: { id: true, name: true, type: true }
            },
            _count: { select: { records: true } }
          }
        })
      : []
    const tableLinks = tableLinksFromBase({ id: input.baseId ?? "", tables })
    const blocks: Prisma.AppPageBlockCreateManyInput[] = [
      {
        pageId: page.id,
        type: "summary",
        title: "业务目标",
        config: {
          description: input.description ?? "把业务流程沉淀为结构化数据和协同入口。",
          outcomes: ["统一入口", "沉淀数据", "追踪流程"],
          tableCount: tableLinks.length
        },
        sortOrder: 1000
      },
      {
        pageId: page.id,
        type: "tableList",
        title: "业务数据",
        config: { tables: tableLinks },
        sortOrder: 2000
      },
      {
        pageId: page.id,
        type: "dashboard",
        title: "业务概览",
        config: { limit: 6 },
        sortOrder: 2500
      }
    ]
    if (tableLinks[0]?.tableId) {
      blocks.push({
        pageId: page.id,
        type: "recordList",
        title: "最近记录",
        config: recordListConfig({ tableId: tableLinks[0].tableId, viewId: tableLinks[0].viewId, limit: 5 }, tableLinks),
        sortOrder: 2750
      })
    }
    if (hasFormLinks(tableLinks)) {
      blocks.push({
        pageId: page.id,
        type: "formLinks",
        title: "表单入口",
        config: normalizeBlockConfig("formLinks", { limit: 6 }, { workspaceId: app.workspaceId, description: app.description, tables: tableLinks }),
        sortOrder: 2850
      })
    }
    if (needsWorkflowInbox(input.name, tableLinks)) {
      blocks.splice(1, 0, {
        pageId: page.id,
        type: "workflowInbox",
        title: "待审批",
        config: { limit: 8 },
        sortOrder: 1500
      })
    }
    await tx.appPageBlock.createMany({
      data: blocks
    })
    await tx.appMember.create({
      data: {
        appId: app.id,
        userId,
        role: "manager"
      }
    })
    await tx.activity.create({
      data: {
        workspaceId: input.workspaceId,
        actorId: userId,
        action: "app.created",
        payload: {
          appId: app.id,
          baseId: app.baseId,
          name: app.name
        } as Prisma.InputJsonObject
      }
    })
    return tx.businessApp.findUniqueOrThrow({
      where: { id: app.id },
      include: appInclude(userId)
    })
  })
}

export async function createAppPage(userId: string, appId: string, input: z.infer<typeof createAppPageSchema>) {
  const app = await requireAppPermission(userId, appId, "manage")
  const count = await prisma.appPage.count({ where: { appId, deletedAt: null } })
  const tables = await tableLinksForApp(userId, app)
  return prisma.$transaction(async (tx) => {
    const page = await tx.appPage.create({
      data: {
        appId,
        name: input.name,
        icon: input.icon ?? "页",
        sortOrder: (count + 1) * 1000,
        createdById: userId
      }
    })
    const blocks = defaultPageBlocks({
      pageId: page.id,
      template: input.template,
      context: { workspaceId: app.workspaceId, description: app.description, tables }
    })
    if (blocks.length > 0) await tx.appPageBlock.createMany({ data: blocks })
    await tx.activity.create({
      data: {
        workspaceId: app.workspaceId,
        actorId: userId,
        action: "app.page.created",
        payload: { appId, pageId: page.id, name: page.name, template: input.template } as Prisma.InputJsonObject
      }
    })
    return {
      page: await tx.appPage.findUniqueOrThrow({
        where: { id: page.id },
        include: {
          blocks: {
            orderBy: { sortOrder: "asc" }
          }
        }
      })
    }
  })
}

export async function updateAppPage(userId: string, pageId: string, input: z.infer<typeof updateAppPageSchema>) {
  const page = await getPageWithApp(pageId)
  await requireAppPermission(userId, page.appId, "manage")
  const updated = await prisma.appPage.update({
    where: { id: pageId },
    data: {
      name: input.name,
      icon: input.icon,
      sortOrder: input.sortOrder
    },
    include: {
      blocks: {
        orderBy: { sortOrder: "asc" }
      }
    }
  })
  await prisma.activity.create({
    data: {
      workspaceId: page.app.workspaceId,
      actorId: userId,
      action: "app.page.updated",
      payload: { appId: page.appId, pageId, input } as Prisma.InputJsonObject
    }
  })
  return { page: updated }
}

export async function deleteAppPage(userId: string, pageId: string) {
  const page = await getPageWithApp(pageId)
  await requireAppPermission(userId, page.appId, "manage")
  const pageCount = await prisma.appPage.count({ where: { appId: page.appId, deletedAt: null } })
  if (pageCount <= 1) throw badRequest("At least one app page is required")
  await prisma.$transaction(async (tx) => {
    await tx.appPage.update({
      where: { id: pageId },
      data: { deletedAt: new Date() }
    })
    await tx.activity.create({
      data: {
        workspaceId: page.app.workspaceId,
        actorId: userId,
        action: "app.page.deleted",
        payload: { appId: page.appId, pageId, name: page.name } as Prisma.InputJsonObject
      }
    })
  })
  return { ok: true }
}

export async function duplicateAppPage(userId: string, pageId: string, input: z.infer<typeof duplicateAppPageSchema>) {
  const sourcePage = await prisma.appPage.findFirst({
    where: { id: pageId, deletedAt: null },
    include: {
      app: {
        include: { base: true }
      },
      blocks: {
        orderBy: { sortOrder: "asc" }
      }
    }
  })
  if (!sourcePage || sourcePage.app.deletedAt || sourcePage.app.base?.deletedAt) throw notFound("App page not found")
  await requireAppPermission(userId, sourcePage.appId, "copy")
  const count = await prisma.appPage.count({ where: { appId: sourcePage.appId, deletedAt: null } })
  return prisma.$transaction(async (tx) => {
    const page = await tx.appPage.create({
      data: {
        appId: sourcePage.appId,
        name: input.name ?? `${sourcePage.name} 副本`,
        icon: input.icon === undefined ? sourcePage.icon : input.icon,
        sortOrder: (count + 1) * 1000,
        createdById: userId
      }
    })
    if (sourcePage.blocks.length > 0) {
      await tx.appPageBlock.createMany({
        data: sourcePage.blocks.map((block) => ({
          pageId: page.id,
          type: block.type,
          title: block.title,
          config: block.config as Prisma.InputJsonValue,
          sortOrder: block.sortOrder
        }))
      })
    }
    await tx.activity.create({
      data: {
        workspaceId: sourcePage.app.workspaceId,
        actorId: userId,
        action: "app.page.duplicated",
        payload: { appId: sourcePage.appId, sourcePageId: pageId, pageId: page.id, name: page.name } as Prisma.InputJsonObject
      }
    })
    return {
      page: await tx.appPage.findUniqueOrThrow({
        where: { id: page.id },
        include: {
          blocks: {
            orderBy: { sortOrder: "asc" }
          }
        }
      })
    }
  })
}

export async function createAppPageBlock(userId: string, pageId: string, input: z.infer<typeof createAppPageBlockSchema>) {
  const page = await getPageWithApp(pageId)
  await requireAppPermission(userId, page.appId, "manage")
  const count = await prisma.appPageBlock.count({ where: { pageId } })
  const tables = await tableLinksForApp(userId, page.app)
  const block = await prisma.appPageBlock.create({
    data: {
      pageId,
      type: input.type,
      title: input.title ?? defaultBlockTitle(input.type),
      config: normalizeBlockConfig(input.type, input.config, { workspaceId: page.app.workspaceId, description: page.app.description, tables }),
      sortOrder: (count + 1) * 1000
    }
  })
  await prisma.activity.create({
    data: {
      workspaceId: page.app.workspaceId,
      actorId: userId,
      action: "app.block.created",
      payload: { appId: page.appId, pageId, blockId: block.id, type: block.type } as Prisma.InputJsonObject
    }
  })
  return { block }
}

function defaultBlockTitle(type: (typeof appBlockTypes)[number]) {
  if (type === "summary") return "业务目标"
  if (type === "tableList") return "业务数据"
  if (type === "quickLinks") return "常用入口"
  if (type === "dashboard") return "业务概览"
  if (type === "recordList") return "记录列表"
  if (type === "formLinks") return "表单入口"
  if (type === "workflowInbox") return "待审批"
  if (type === "activity") return "最近动态"
  return "文本"
}

export async function updateAppPageBlock(userId: string, blockId: string, input: z.infer<typeof updateAppPageBlockSchema>) {
  const block = await getBlockWithPage(blockId)
  await requireAppPermission(userId, block.page.appId, "manage")
  const type = block.type as (typeof appBlockTypes)[number]
  const tables = await tableLinksForApp(userId, block.page.app)
  const nextConfig = input.config ? { ...asConfigObject(block.config), ...input.config } : undefined
  const updated = await prisma.appPageBlock.update({
    where: { id: blockId },
    data: {
      title: input.title,
      config: nextConfig ? normalizeBlockConfig(type, nextConfig, { workspaceId: block.page.app.workspaceId, description: block.page.app.description, tables }) : undefined,
      sortOrder: input.sortOrder
    }
  })
  await prisma.activity.create({
    data: {
      workspaceId: block.page.app.workspaceId,
      actorId: userId,
      action: "app.block.updated",
      payload: { appId: block.page.appId, pageId: block.pageId, blockId, input } as Prisma.InputJsonObject
    }
  })
  return { block: updated }
}

export async function deleteAppPageBlock(userId: string, blockId: string) {
  const block = await getBlockWithPage(blockId)
  await requireAppPermission(userId, block.page.appId, "manage")
  await prisma.$transaction(async (tx) => {
    await tx.appPageBlock.delete({ where: { id: blockId } })
    await tx.activity.create({
      data: {
        workspaceId: block.page.app.workspaceId,
        actorId: userId,
        action: "app.block.deleted",
        payload: { appId: block.page.appId, pageId: block.pageId, blockId, type: block.type } as Prisma.InputJsonObject
      }
    })
  })
  return { ok: true }
}

export async function updateAppAccess(userId: string, appId: string, input: z.infer<typeof updateAppAccessSchema>) {
  const app = await requireAppPermission(userId, appId, "manage")
  const tableWhere = await visibleTableWhere(userId, app.workspaceId)
  const before = {
    visibility: app.visibility,
    dashboardPolicy: app.dashboardPolicy,
    pageCopyPolicy: app.pageCopyPolicy
  }
  return prisma.$transaction(async (tx) => {
    const updated = await tx.businessApp.update({
      where: { id: appId },
      data: {
        visibility: input.visibility,
        dashboardPolicy: input.dashboardPolicy,
        pageCopyPolicy: input.pageCopyPolicy
      },
      include: appInclude(userId, tableWhere)
    })
    await createPermissionActivity(tx, {
      workspaceId: app.workspaceId,
      actorId: userId,
      action: "app.access.updated",
      payload: jsonObject({
        appId,
        visibility: input.visibility,
        dashboardPolicy: input.dashboardPolicy,
        pageCopyPolicy: input.pageCopyPolicy,
        before,
        after: {
          visibility: updated.visibility,
          dashboardPolicy: updated.dashboardPolicy,
          pageCopyPolicy: updated.pageCopyPolicy
        }
      })
    })
    return { app: updated }
  })
}

export async function upsertAppMember(userId: string, appId: string, input: z.infer<typeof upsertAppMemberSchema>) {
  const app = await requireAppPermission(userId, appId, "manage")
  const user = await prisma.user.findUnique({ where: { email: input.email } })
  if (!user) throw notFound("User not found")
  const membership = await getMembership(user.id, app.workspaceId)
  if (!membership) throw notFound("User must be a workspace member before joining the app")
  return prisma.$transaction(async (tx) => {
    const existing = await tx.appMember.findUnique({
      where: { appId_userId: { appId, userId: user.id } }
    })
    if (existing?.role === "manager" && input.role !== "manager") {
      const managerCount = await tx.appMember.count({ where: { appId, role: "manager" } })
      if (wouldLeaveWithoutManager({ currentRole: existing.role, nextRole: input.role, managerCount })) {
        throw badRequest("At least one app manager is required")
      }
    }
    const member = await tx.appMember.upsert({
      where: { appId_userId: { appId, userId: user.id } },
      create: { appId, userId: user.id, role: input.role },
      update: { role: input.role },
      include: { user: { select: { id: true, email: true, name: true, avatarUrl: true } } }
    })
    await createPermissionActivity(tx, {
      workspaceId: app.workspaceId,
      actorId: userId,
      action: "app.member.upserted",
      payload: {
        appId,
        memberUserId: user.id,
        email: user.email,
        role: input.role,
        before: existing ? { role: existing.role } : null,
        after: { role: input.role }
      } as Prisma.InputJsonObject
    })
    return { member }
  })
}

export async function removeAppMember(userId: string, appId: string, input: z.infer<typeof removeAppMemberSchema>) {
  const app = await requireAppPermission(userId, appId, "manage")
  const targetUser = input.userId
    ? await prisma.user.findUnique({ where: { id: input.userId } })
    : await prisma.user.findUnique({ where: { email: input.email } })
  if (!targetUser) throw notFound("User not found")

  return prisma.$transaction(async (tx) => {
    const member = await tx.appMember.findUnique({
      where: { appId_userId: { appId, userId: targetUser.id } }
    })
    if (!member) return { ok: true, removed: false, memberUserId: targetUser.id }
    if (member.role === "manager") {
      const managerCount = await tx.appMember.count({ where: { appId, role: "manager" } })
      if (managerCount <= 1) throw badRequest("At least one app manager is required")
    }
    await tx.appMember.delete({
      where: { appId_userId: { appId, userId: targetUser.id } }
    })
    await createPermissionActivity(tx, {
      workspaceId: app.workspaceId,
      actorId: userId,
      action: "app.member.removed",
      payload: { appId, memberUserId: targetUser.id, email: targetUser.email, role: member.role, before: { role: member.role }, after: null } as Prisma.InputJsonObject
    })
    return { ok: true, removed: true, memberUserId: targetUser.id, role: member.role }
  })
}

export async function createTemplateApp(
  tx: Prisma.TransactionClient,
  input: {
    userId: string
    workspaceId: string
    baseId: string
    name: string
    icon: string
    color: string
    description: string
    outcomes: string[]
    tables: Array<{
      id: string
      name: string
      icon: string | null
      views: Array<{ id: string; name: string; type: string }>
      recordCount: number
    }>
    sortOrder: number
  }
) {
  const app = await tx.businessApp.create({
    data: {
      workspaceId: input.workspaceId,
      baseId: input.baseId,
      name: input.name,
      icon: input.icon,
      color: input.color,
      description: input.description,
      visibility: "workspace",
      sortOrder: input.sortOrder,
      createdById: input.userId
    }
  })
  const page = await tx.appPage.create({
    data: {
      appId: app.id,
      name: "业务首页",
      icon: "首",
      sortOrder: 1000,
      createdById: input.userId
    }
  })
  const tableLinks = input.tables.map((table) => ({
    tableId: table.id,
    name: table.name,
    icon: table.icon,
    recordCount: table.recordCount,
    viewId: table.views[0]?.id,
    viewType: table.views[0]?.type ?? "grid",
    views: table.views.map((view) => ({ id: view.id, name: view.name, type: view.type, formShare: null }))
  }))
  const blocks: Prisma.AppPageBlockCreateManyInput[] = [
    {
      pageId: page.id,
      type: "summary",
      title: "业务目标",
      config: {
        description: input.description,
        outcomes: input.outcomes,
        tableCount: input.tables.length
      },
      sortOrder: 1000
    },
    {
      pageId: page.id,
      type: "tableList",
      title: "业务数据",
      config: { tables: tableLinks },
      sortOrder: 2000
    },
    {
      pageId: page.id,
      type: "dashboard",
      title: "业务概览",
      config: { limit: 6 },
      sortOrder: 2500
    },
    {
      pageId: page.id,
      type: "recordList",
      title: "最近记录",
      config: recordListConfig({ tableId: tableLinks[0]?.tableId, viewId: tableLinks[0]?.viewId, limit: 5 }, tableLinks),
      sortOrder: 2750
    },
    {
      pageId: page.id,
      type: "quickLinks",
      title: "常用入口",
      config: {
        links: tableLinks.slice(0, 4).map((table) => ({
          label: table.name,
          href: table.viewId ? `/tables/${table.tableId}/views/${table.viewId}` : `/bases/${input.baseId}`
        }))
      },
      sortOrder: 3000
    },
    {
      pageId: page.id,
      type: "activity",
      title: "最近动态",
      config: { workspaceId: input.workspaceId },
      sortOrder: 4000
    }
  ]
  if (hasFormLinks(tableLinks)) {
    blocks.splice(4, 0, {
      pageId: page.id,
      type: "formLinks",
      title: "表单入口",
      config: normalizeBlockConfig("formLinks", { limit: 6 }, { workspaceId: input.workspaceId, description: input.description, tables: tableLinks }),
      sortOrder: 2850
    })
  }
  if (needsWorkflowInbox(input.name, tableLinks)) {
    blocks.splice(1, 0, {
      pageId: page.id,
      type: "workflowInbox",
      title: "待审批",
      config: { limit: 8 },
      sortOrder: 1500
    })
  }
  await tx.appPageBlock.createMany({
    data: blocks
  })
  await tx.appMember.create({
    data: {
      appId: app.id,
      userId: input.userId,
      role: "manager"
    }
  })
  return tx.businessApp.findUniqueOrThrow({
    where: { id: app.id },
    include: appInclude(input.userId)
  })
}
