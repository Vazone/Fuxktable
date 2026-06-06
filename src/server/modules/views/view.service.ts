import { z } from "zod"
import { Prisma } from "@prisma/client"
import { nameSchema, viewConfigSchema } from "@/server/common/schemas"
import { badRequest } from "@/server/common/errors"
import { jsonObject } from "@/server/common/json"
import { prisma } from "@/server/db/prisma"
import { getTableWithWorkspace, getViewWithWorkspace } from "@/server/modules/tables/resource"
import { requireTablePermission } from "@/server/modules/tables/table-permissions"
import { createPermissionActivity } from "@/server/modules/permissions/permission-audit"
import { recordsForExport } from "@/server/modules/records/record.service"
import { recordsToCsv } from "@/server/modules/views/csv"
import { requireViewVisible, viewVisibilitySchema } from "@/server/modules/views/view-permissions"
import type { ViewConfig } from "@/server/modules/views/view-query"

export const createViewSchema = z.object({
  tableId: z.string().min(1),
  name: nameSchema,
  type: z.enum(["grid", "kanban", "calendar", "gantt", "dashboard", "form"]).default("grid"),
  visibility: viewVisibilitySchema.default("workspace"),
  config: viewConfigSchema.default({})
})

export const updateViewSchema = z.object({
  name: nameSchema.optional(),
  config: viewConfigSchema.optional(),
  sortOrder: z.number().int().optional(),
  visibility: viewVisibilitySchema.optional()
})

export async function createView(userId: string, input: z.infer<typeof createViewSchema>) {
  const table = await getTableWithWorkspace(input.tableId)
  await requireTablePermission(userId, input.tableId, "manage")
  const count = await prisma.view.count({ where: { tableId: input.tableId } })
  return prisma.$transaction(async (tx) => {
    const view = await tx.view.create({
      data: {
        tableId: input.tableId,
        name: input.name,
        type: input.type,
        visibility: input.visibility,
        config: input.config as Prisma.InputJsonObject,
        sortOrder: (count + 1) * 1000,
        createdById: userId
      }
    })
    await tx.activity.create({
      data: {
        workspaceId: table.base.workspaceId,
        tableId: input.tableId,
        actorId: userId,
        action: "view.created",
        payload: { viewId: view.id, name: view.name, type: view.type, visibility: view.visibility } as Prisma.InputJsonObject
      }
    })
    return view
  })
}

export async function updateView(userId: string, viewId: string, input: z.infer<typeof updateViewSchema>) {
  const view = await getViewWithWorkspace(viewId)
  await requireTablePermission(userId, view.tableId, input.visibility !== undefined || view.visibility === "private" ? "manage" : "update")
  const before = {
    name: view.name,
    visibility: view.visibility,
    sortOrder: view.sortOrder
  }
  return prisma.$transaction(async (tx) => {
    const updated = await tx.view.update({
      where: { id: viewId },
      data: {
        name: input.name,
        config: input.config as Prisma.InputJsonObject | undefined,
        sortOrder: input.sortOrder,
        visibility: input.visibility
      }
    })
    await createPermissionActivity(tx, {
      workspaceId: view.table.base.workspaceId,
      tableId: view.tableId,
      actorId: userId,
      action: "view.updated",
      payload: jsonObject({
        viewId,
        name: input.name,
        hasConfig: Boolean(input.config),
        sortOrder: input.sortOrder,
        visibility: input.visibility,
        before,
        after: {
          name: updated.name,
          visibility: updated.visibility,
          sortOrder: updated.sortOrder
        }
      })
    })
    return updated
  })
}

export async function duplicateView(userId: string, viewId: string) {
  const view = await requireViewVisible(userId, viewId)
  await requireTablePermission(userId, view.tableId, "copy")
  const count = await prisma.view.count({ where: { tableId: view.tableId } })
  return prisma.$transaction(async (tx) => {
    const duplicated = await tx.view.create({
      data: {
        tableId: view.tableId,
        name: `${view.name} 副本`,
        type: view.type,
        visibility: view.visibility,
        config: view.config as Prisma.InputJsonValue,
        sortOrder: (count + 1) * 1000,
        createdById: userId
      }
    })
    await tx.activity.create({
      data: {
        workspaceId: view.table.base.workspaceId,
        tableId: view.tableId,
        actorId: userId,
        action: "view.duplicated",
        payload: { sourceViewId: view.id, viewId: duplicated.id, name: duplicated.name, type: duplicated.type, visibility: duplicated.visibility } as Prisma.InputJsonObject
      }
    })
    return duplicated
  })
}

export async function deleteView(userId: string, viewId: string) {
  const view = await getViewWithWorkspace(viewId)
  await requireTablePermission(userId, view.tableId, "manage")
  const activeCount = await prisma.view.count({ where: { tableId: view.tableId, deletedAt: null } })
  if (activeCount <= 1) throw badRequest("At least one view is required")
  await prisma.$transaction(async (tx) => {
    await tx.view.update({ where: { id: viewId }, data: { deletedAt: new Date() } })
    await tx.activity.create({
      data: {
        workspaceId: view.table.base.workspaceId,
        tableId: view.tableId,
        actorId: userId,
        action: "view.deleted",
        payload: { viewId, name: view.name, type: view.type } as Prisma.InputJsonObject
      }
    })
  })
  return { ok: true }
}

export async function exportViewCsv(userId: string, viewId: string) {
  await requireViewVisible(userId, viewId)
  const { view, table, fields, records } = await recordsForExport(userId, viewId)
  const csv = recordsToCsv(records, fields, view.config as ViewConfig)
  return {
    filename: `${table.name}-${view.name}.csv`,
    csv
  }
}
