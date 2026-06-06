import { z } from "zod"
import { Prisma } from "@prisma/client"
import { nameSchema, optionalIconSchema } from "@/server/common/schemas"
import { jsonObject } from "@/server/common/json"
import { prisma } from "@/server/db/prisma"
import { requirePermission } from "@/server/permissions/policy"
import { getBaseWithWorkspace } from "@/server/modules/tables/resource"
import { visibleTableWhere } from "@/server/modules/tables/table-permissions"
import { visibleFieldsForUser } from "@/server/modules/fields/field-visibility"
import { visibleViewWhere } from "@/server/modules/views/view-permissions"

export const createBaseSchema = z.object({
  workspaceId: z.string().min(1),
  name: nameSchema,
  icon: optionalIconSchema.default("B"),
  color: z.string().trim().max(40).default("moss")
})

export const updateBaseSchema = z.object({
  name: nameSchema.optional(),
  icon: optionalIconSchema.optional(),
  color: z.string().trim().max(40).optional(),
  sortOrder: z.number().int().optional()
})

export async function listBases(userId: string, workspaceId: string) {
  await requirePermission(userId, workspaceId, "read")
  const tableWhere = await visibleTableWhere(userId, workspaceId)
  return prisma.base.findMany({
    where: { workspaceId, deletedAt: null },
    include: {
      tables: {
        where: tableWhere,
        orderBy: { sortOrder: "asc" },
        select: { id: true, name: true, icon: true, sortOrder: true }
      }
    },
    orderBy: { sortOrder: "asc" }
  })
}

export async function createBase(userId: string, input: z.infer<typeof createBaseSchema>) {
  await requirePermission(userId, input.workspaceId, "manage")
  const count = await prisma.base.count({ where: { workspaceId: input.workspaceId } })
  return prisma.$transaction(async (tx) => {
    const base = await tx.base.create({
      data: {
        workspaceId: input.workspaceId,
        name: input.name,
        icon: input.icon,
        color: input.color,
        sortOrder: (count + 1) * 1000,
        createdById: userId
      }
    })
    await tx.activity.create({
      data: {
        workspaceId: input.workspaceId,
        actorId: userId,
        action: "base.created",
        payload: { baseId: base.id, name: base.name } as Prisma.InputJsonObject
      }
    })
    return base
  })
}

export async function getBase(userId: string, baseId: string) {
  const base = await getBaseWithWorkspace(baseId)
  await requirePermission(userId, base.workspaceId, "read")
  const tableWhere = await visibleTableWhere(userId, base.workspaceId)
  const viewWhere = visibleViewWhere(userId)
  const result = await prisma.base.findFirst({
    where: { id: baseId, deletedAt: null },
    include: {
      workspace: true,
      tables: {
        where: tableWhere,
        include: {
          fields: { where: { deletedAt: null }, orderBy: { sortOrder: "asc" } },
          views: { where: viewWhere, orderBy: { sortOrder: "asc" } }
        },
        orderBy: { sortOrder: "asc" }
      }
    }
  })
  if (!result) return result
  return {
    ...result,
    tables: await Promise.all(
      result.tables.map(async (table) => ({
        ...table,
        fields: await visibleFieldsForUser(userId, table.id, table.fields)
      }))
    )
  }
}

export async function updateBase(userId: string, baseId: string, input: z.infer<typeof updateBaseSchema>) {
  const base = await getBaseWithWorkspace(baseId)
  await requirePermission(userId, base.workspaceId, "manage")
  return prisma.$transaction(async (tx) => {
    const updated = await tx.base.update({
      where: { id: baseId },
      data: input
    })
    await tx.activity.create({
      data: {
        workspaceId: base.workspaceId,
        actorId: userId,
        action: "base.updated",
        payload: jsonObject({ baseId, ...input })
      }
    })
    return updated
  })
}

export async function deleteBase(userId: string, baseId: string) {
  const base = await getBaseWithWorkspace(baseId)
  await requirePermission(userId, base.workspaceId, "delete")
  return prisma.$transaction(async (tx) => {
    const deleted = await tx.base.update({
      where: { id: baseId },
      data: { deletedAt: new Date() }
    })
    await tx.activity.create({
      data: {
        workspaceId: base.workspaceId,
        actorId: userId,
        action: "base.deleted",
        payload: { baseId, name: base.name } as Prisma.InputJsonObject
      }
    })
    return deleted
  })
}
