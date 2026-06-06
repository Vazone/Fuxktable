import { z } from "zod"
import { Prisma } from "@prisma/client"
import { nameSchema, optionalIconSchema } from "@/server/common/schemas"
import { jsonObject } from "@/server/common/json"
import { prisma } from "@/server/db/prisma"
import { requirePermission } from "@/server/permissions/policy"
import { getBaseWithWorkspace } from "@/server/modules/tables/resource"
import { requireTablePermission, visibleTableWhere } from "@/server/modules/tables/table-permissions"
import { visibleViewWhere } from "@/server/modules/views/view-permissions"
import { visibleFieldsForUser } from "@/server/modules/fields/field-visibility"
import { withInferredSemantic } from "@/server/modules/fields/field-semantics"

export const createTableSchema = z.object({
  baseId: z.string().min(1),
  name: nameSchema,
  icon: optionalIconSchema.default("T"),
  description: z.string().trim().max(500).optional().nullable()
})

export const updateTableSchema = z.object({
  name: nameSchema.optional(),
  icon: optionalIconSchema.optional(),
  description: z.string().trim().max(500).optional().nullable(),
  sortOrder: z.number().int().optional()
})

export async function createTable(userId: string, input: z.infer<typeof createTableSchema>) {
  const base = await getBaseWithWorkspace(input.baseId)
  await requirePermission(userId, base.workspaceId, "manage")
  const count = await prisma.dataTable.count({ where: { baseId: input.baseId } })

  return prisma.$transaction(async (tx) => {
    const table = await tx.dataTable.create({
      data: {
        baseId: input.baseId,
        name: input.name,
        icon: input.icon,
        description: input.description,
        sortOrder: (count + 1) * 1000,
        createdById: userId
      }
    })
    await tx.tableMember.create({
      data: {
        tableId: table.id,
        userId,
        role: "manager"
      }
    })
    const primaryField = await tx.field.create({
      data: {
        tableId: table.id,
        name: "名称",
        type: "text",
        config: withInferredSemantic("名称", "text", {}),
        isPrimary: true,
        isRequired: false,
        sortOrder: 1000,
        createdById: userId
      }
    })
    const statusField = await tx.field.create({
      data: {
        tableId: table.id,
        name: "状态",
        type: "singleSelect",
        config: withInferredSemantic("状态", "singleSelect", {
          options: [
            { id: "todo", label: "待处理", color: "gray" },
            { id: "doing", label: "进行中", color: "sky" },
            { id: "done", label: "已完成", color: "moss" }
          ]
        }),
        sortOrder: 2000,
        createdById: userId
      }
    })
    const startField = await tx.field.create({
      data: {
        tableId: table.id,
        name: "开始日期",
        type: "date",
        config: withInferredSemantic("开始日期", "date", {}),
        sortOrder: 3000,
        createdById: userId
      }
    })
    const dueField = await tx.field.create({
      data: {
        tableId: table.id,
        name: "截止日期",
        type: "date",
        config: withInferredSemantic("截止日期", "date", {}),
        sortOrder: 4000,
        createdById: userId
      }
    })
    const doneField = await tx.field.create({
      data: {
        tableId: table.id,
        name: "完成",
        type: "checkbox",
        config: withInferredSemantic("完成", "checkbox", {}),
        sortOrder: 5000,
        createdById: userId
      }
    })
    const view = await tx.view.create({
      data: {
        tableId: table.id,
        name: "默认视图",
        type: "grid",
        config: {
          filters: { operator: "and", conditions: [] },
          sorts: [],
          hiddenFieldIds: [],
          fieldOrder: [primaryField.id, statusField.id, startField.id, dueField.id, doneField.id],
          fieldWidths: {
            [primaryField.id]: 260,
            [statusField.id]: 150,
            [startField.id]: 150,
            [dueField.id]: 150,
            [doneField.id]: 120
          },
          rowHeight: "medium"
        },
        sortOrder: 1000,
        createdById: userId
      }
    })
    const kanbanView = await tx.view.create({
      data: {
        tableId: table.id,
        name: "状态看板",
        type: "kanban",
        config: {
          filters: { operator: "and", conditions: [] },
          sorts: [],
          hiddenFieldIds: [],
          fieldOrder: [primaryField.id, statusField.id, startField.id, dueField.id, doneField.id],
          fieldWidths: {
            [primaryField.id]: 260,
            [statusField.id]: 150,
            [startField.id]: 150,
            [dueField.id]: 150,
            [doneField.id]: 120
          },
          rowHeight: "medium",
          kanban: {
            groupFieldId: statusField.id,
            titleFieldId: primaryField.id
          }
        },
        sortOrder: 2000,
        createdById: userId
      }
    })
    const calendarView = await tx.view.create({
      data: {
        tableId: table.id,
        name: "日历排期",
        type: "calendar",
        config: {
          filters: { operator: "and", conditions: [] },
          sorts: [],
          hiddenFieldIds: [],
          fieldOrder: [primaryField.id, statusField.id, startField.id, dueField.id, doneField.id],
          rowHeight: "medium",
          calendar: {
            dateFieldId: dueField.id,
            titleFieldId: primaryField.id
          }
        },
        sortOrder: 3000,
        createdById: userId
      }
    })
    const ganttView = await tx.view.create({
      data: {
        tableId: table.id,
        name: "甘特时间线",
        type: "gantt",
        config: {
          filters: { operator: "and", conditions: [] },
          sorts: [],
          hiddenFieldIds: [],
          fieldOrder: [primaryField.id, statusField.id, startField.id, dueField.id, doneField.id],
          gantt: {
            startFieldId: startField.id,
            endFieldId: dueField.id,
            titleFieldId: primaryField.id,
            groupFieldId: statusField.id
          }
        },
        sortOrder: 4000,
        createdById: userId
      }
    })
    const dashboardView = await tx.view.create({
      data: {
        tableId: table.id,
        name: "仪表盘",
        type: "dashboard",
        config: {
          filters: { operator: "and", conditions: [] },
          hiddenFieldIds: [],
          fieldOrder: [primaryField.id, statusField.id, startField.id, dueField.id, doneField.id],
          dashboard: {
            groupFieldId: statusField.id,
            dateFieldId: dueField.id
          }
        },
        sortOrder: 5000,
        createdById: userId
      }
    })
    const formView = await tx.view.create({
      data: {
        tableId: table.id,
        name: "表单收集",
        type: "form",
        config: {
          filters: { operator: "and", conditions: [] },
          hiddenFieldIds: [doneField.id],
          fieldOrder: [primaryField.id, statusField.id, startField.id, dueField.id, doneField.id],
          form: {
            description: "收集新记录并自动写入当前数据表",
            submitLabel: "提交"
          }
        },
        sortOrder: 6000,
        createdById: userId
      }
    })
    await tx.activity.create({
      data: {
        workspaceId: base.workspaceId,
        tableId: table.id,
        actorId: userId,
        action: "table.created",
        payload: {
          name: table.name,
          fieldCount: 5,
          viewTypes: ["grid", "kanban", "calendar", "gantt", "dashboard", "form"]
        } as Prisma.InputJsonObject
      }
    })
    return {
      ...table,
      fields: [primaryField, statusField, startField, dueField, doneField],
      views: [view, kanbanView, calendarView, ganttView, dashboardView, formView]
    }
  })
}

export async function getTable(userId: string, tableId: string) {
  const table = await requireTablePermission(userId, tableId, "read")
  const tableWhere = await visibleTableWhere(userId, table.base.workspaceId)
  const viewWhere = visibleViewWhere(userId)
  const result = await prisma.dataTable.findFirst({
    where: { id: tableId, deletedAt: null },
    include: {
      base: {
        include: {
          workspace: true,
          tables: {
            where: tableWhere,
            orderBy: { sortOrder: "asc" },
            select: {
              id: true,
              name: true,
              icon: true,
              sortOrder: true,
              views: {
                where: viewWhere,
                orderBy: { sortOrder: "asc" },
                select: { id: true, name: true, type: true, visibility: true, config: true, tableId: true }
              },
              fields: {
                where: { deletedAt: null },
                orderBy: { sortOrder: "asc" },
                select: {
                  id: true,
                  tableId: true,
                  name: true,
                  type: true,
                  config: true,
                  visibility: true,
                  isPrimary: true,
                  isRequired: true,
                  sortOrder: true
                }
              }
            }
          }
        }
      },
      fields: { where: { deletedAt: null }, orderBy: { sortOrder: "asc" } },
      views: { where: viewWhere, orderBy: { sortOrder: "asc" } },
      members: {
        include: { user: { select: { id: true, email: true, name: true, avatarUrl: true } } },
        orderBy: { createdAt: "asc" }
      }
    }
  })
  if (!result) return result
  const [fields, baseTables] = await Promise.all([
    visibleFieldsForUser(userId, tableId, result.fields),
    Promise.all(
      result.base.tables.map(async (baseTable) => ({
        ...baseTable,
        fields: await visibleFieldsForUser(userId, baseTable.id, baseTable.fields)
      }))
    )
  ])
  return {
    ...result,
    fields,
    base: {
      ...result.base,
      tables: baseTables
    }
  }
}

export async function updateTable(userId: string, tableId: string, input: z.infer<typeof updateTableSchema>) {
  const table = await requireTablePermission(userId, tableId, "manage")
  return prisma.$transaction(async (tx) => {
    const updated = await tx.dataTable.update({
      where: { id: tableId },
      data: input
    })
    await tx.activity.create({
      data: {
        workspaceId: table.base.workspaceId,
        tableId,
        actorId: userId,
        action: "table.updated",
        payload: jsonObject({ ...input })
      }
    })
    return updated
  })
}

export async function deleteTable(userId: string, tableId: string) {
  const table = await requireTablePermission(userId, tableId, "delete")
  return prisma.$transaction(async (tx) => {
    const deleted = await tx.dataTable.update({
      where: { id: tableId },
      data: { deletedAt: new Date() }
    })
    await tx.activity.create({
      data: {
        workspaceId: table.base.workspaceId,
        tableId,
        actorId: userId,
        action: "table.deleted",
        payload: { name: table.name } as Prisma.InputJsonObject
      }
    })
    return deleted
  })
}
