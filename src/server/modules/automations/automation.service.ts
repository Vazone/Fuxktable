import { z } from "zod"
import { Prisma, type DataRecord, type Field } from "@prisma/client"
import { notFound } from "@/server/common/errors"
import { jsonObject } from "@/server/common/json"
import {
  automationActionSchema,
  automationTriggerSchema,
  createAutomationRuleSchema,
  filtersSchema,
  updateAutomationRuleSchema
} from "@/server/common/schemas"
import { prisma } from "@/server/db/prisma"
import { validateRecordValues } from "@/server/modules/fields/field-values"
import { createNotifications } from "@/server/modules/notifications/notification.service"
import { getTableWithWorkspace } from "@/server/modules/tables/resource"
import { visibleRecordIdsForUser } from "@/server/modules/records/record-permissions"
import { requireTablePermission } from "@/server/modules/tables/table-permissions"
import { applyFilters, type ViewConfig } from "@/server/modules/views/view-query"

type AutomationTrigger = z.infer<typeof automationTriggerSchema>
type AutomationAction = z.infer<typeof automationActionSchema>
type RecordWithValues = Omit<DataRecord, "values"> & { values: Record<string, unknown> }

const automationInclude = {
  createdBy: { select: { id: true, email: true, name: true, avatarUrl: true } },
  runs: { orderBy: { createdAt: "desc" }, take: 1 }
} satisfies Prisma.AutomationRuleInclude

function asValues(value: unknown): Record<string, unknown> {
  if (value && typeof value === "object" && !Array.isArray(value)) return value as Record<string, unknown>
  return {}
}

function actionSummary(actions: AutomationAction[]) {
  return actions.map((action) => action.type)
}

async function activeFields(tableId: string) {
  return prisma.field.findMany({
    where: { tableId, deletedAt: null },
    orderBy: { sortOrder: "asc" }
  })
}

async function getAutomationWithWorkspace(ruleId: string) {
  const rule = await prisma.automationRule.findFirst({
    where: { id: ruleId, deletedAt: null },
    include: { table: { include: { base: { include: { workspace: true } } } } }
  })
  if (!rule || rule.table.deletedAt || rule.table.base.deletedAt || rule.table.base.workspace.deletedAt) {
    throw notFound("Automation rule not found")
  }
  return rule
}

function matchesConditions(record: RecordWithValues, conditions: z.infer<typeof filtersSchema>) {
  return applyFilters([record], { filters: conditions } satisfies ViewConfig).length === 1
}

function displayValue(field: Field | undefined, value: unknown) {
  if (value === null || value === undefined || value === "") return ""
  if (field?.type === "checkbox") return value ? "是" : "否"
  if (field?.type === "singleSelect" && typeof value === "string") {
    const options = (field.config as { options?: Array<{ id: string; label: string }> }).options ?? []
    return options.find((option) => option.id === value)?.label ?? value
  }
  if (field?.type === "multiSelect" && Array.isArray(value)) {
    const options = (field.config as { options?: Array<{ id: string; label: string }> }).options ?? []
    return value.map((item) => options.find((option) => option.id === item)?.label ?? item).join(", ")
  }
  if (Array.isArray(value)) return value.join(", ")
  return String(value)
}

function renderTemplate(template: string, context: { record: RecordWithValues; fields: Field[]; tableName: string }) {
  const fieldById = new Map(context.fields.map((field) => [field.id, field]))
  const fieldByName = new Map(context.fields.map((field) => [field.name, field]))
  return template.replace(/\{\{\s*([^}]+?)\s*\}\}/g, (_match, token: string) => {
    if (token === "recordId") return context.record.id
    if (token === "tableName") return context.tableName
    const fieldToken = token.startsWith("field:") ? token.slice("field:".length) : token
    const field = fieldById.get(fieldToken) ?? fieldByName.get(fieldToken)
    return field ? displayValue(field, context.record.values[field.id]) : ""
  })
}

export async function listTableAutomations(userId: string, tableId: string) {
  await requireTablePermission(userId, tableId, "read")
  const rules = await prisma.automationRule.findMany({
    where: { tableId, deletedAt: null },
    include: automationInclude,
    orderBy: { createdAt: "asc" }
  })
  return { rules }
}

export async function createAutomationRule(userId: string, tableId: string, input: z.infer<typeof createAutomationRuleSchema>) {
  const table = await getTableWithWorkspace(tableId)
  await requireTablePermission(userId, tableId, "automate")
  const rule = await prisma.$transaction(async (tx) => {
    const created = await tx.automationRule.create({
      data: {
        tableId,
        name: input.name,
        trigger: input.trigger,
        conditions: input.conditions as Prisma.InputJsonObject,
        actions: input.actions as Prisma.InputJsonArray,
        enabled: input.enabled,
        createdById: userId
      },
      include: automationInclude
    })
    await tx.activity.create({
      data: {
        workspaceId: table.base.workspaceId,
        tableId,
        actorId: userId,
        action: "automation.created",
        payload: jsonObject({ name: created.name, trigger: created.trigger, actions: actionSummary(input.actions) })
      }
    })
    return created
  })
  return rule
}

export async function updateAutomationRule(userId: string, ruleId: string, input: z.infer<typeof updateAutomationRuleSchema>) {
  const existing = await getAutomationWithWorkspace(ruleId)
  await requireTablePermission(userId, existing.tableId, "automate")
  const rule = await prisma.$transaction(async (tx) => {
    const updated = await tx.automationRule.update({
      where: { id: ruleId },
      data: {
        name: input.name,
        trigger: input.trigger,
        conditions: input.conditions as Prisma.InputJsonObject | undefined,
        actions: input.actions as Prisma.InputJsonArray | undefined,
        enabled: input.enabled
      },
      include: automationInclude
    })
    await tx.activity.create({
      data: {
        workspaceId: existing.table.base.workspaceId,
        tableId: existing.tableId,
        actorId: userId,
        action: "automation.updated",
        payload: jsonObject({ name: updated.name, trigger: updated.trigger, enabled: updated.enabled })
      }
    })
    return updated
  })
  return rule
}

export async function deleteAutomationRule(userId: string, ruleId: string) {
  const existing = await getAutomationWithWorkspace(ruleId)
  await requireTablePermission(userId, existing.tableId, "automate")
  await prisma.$transaction(async (tx) => {
    await tx.automationRule.update({
      where: { id: ruleId },
      data: { deletedAt: new Date(), enabled: false }
    })
    await tx.activity.create({
      data: {
        workspaceId: existing.table.base.workspaceId,
        tableId: existing.tableId,
        actorId: userId,
        action: "automation.deleted",
        payload: jsonObject({ name: existing.name })
      }
    })
  })
  return { ok: true }
}

export async function listAutomationRuns(userId: string, ruleId: string, options: { page: number; pageSize: number }) {
  const rule = await getAutomationWithWorkspace(ruleId)
  await requireTablePermission(userId, rule.tableId, "read")
  const visibleRecordIds = await visibleRecordIdsForUser(userId, rule.tableId, "read")
  const skip = (options.page - 1) * options.pageSize
  const where = {
    ruleId,
    OR: [{ recordId: null }, { recordId: { in: visibleRecordIds } }]
  } satisfies Prisma.AutomationRunWhereInput
  const [runs, total] = await prisma.$transaction([
    prisma.automationRun.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip,
      take: options.pageSize
    }),
    prisma.automationRun.count({ where })
  ])
  return { runs, total, page: options.page, pageSize: options.pageSize }
}

export async function runRecordAutomations(userId: string, tableId: string, trigger: AutomationTrigger, record: DataRecord) {
  const table = await getTableWithWorkspace(tableId)
  if (table.automationPolicy === "disabled") return
  const [fields, rules] = await Promise.all([
    activeFields(tableId),
    prisma.automationRule.findMany({
      where: { tableId, trigger, enabled: true, deletedAt: null },
      orderBy: { createdAt: "asc" }
    })
  ])
  const startedRecord: RecordWithValues = { ...record, values: asValues(record.values) }

  for (const rule of rules) {
    let actions: AutomationAction[]
    let conditions: z.infer<typeof filtersSchema>
    try {
      actions = z.array(automationActionSchema).parse(rule.actions)
      conditions = filtersSchema.parse(rule.conditions)
      if (!matchesConditions(startedRecord, conditions)) continue
    } catch (error) {
      await prisma.automationRun.create({
        data: {
          ruleId: rule.id,
          recordId: record.id,
          status: "failed",
          error: error instanceof Error ? error.message : String(error),
          result: jsonObject({})
        }
      })
      continue
    }

    try {
      const result = await prisma.$transaction(async (tx) => {
        const current = await tx.dataRecord.findFirst({
          where: { id: record.id, tableId, deletedAt: null }
        })
        if (!current) throw notFound("Record not found")

        let currentValues = asValues(current.values)
        const executed: Array<Record<string, unknown>> = []
        const recordContext = () => ({ ...current, values: currentValues } satisfies RecordWithValues)

        for (const action of actions) {
          if (action.type === "addComment") {
            const body = renderTemplate(action.body, { record: recordContext(), fields, tableName: table.name })
            const comment = await tx.comment.create({
              data: { recordId: record.id, authorId: userId, body }
            })
            await tx.activity.create({
              data: {
                workspaceId: table.base.workspaceId,
                tableId,
                recordId: record.id,
                actorId: userId,
                action: "comment.created",
                payload: jsonObject({ commentId: comment.id, preview: body.length > 80 ? `${body.slice(0, 77)}...` : body, automationRuleId: rule.id })
              }
            })
            executed.push({ type: action.type, commentId: comment.id })
          }

          if (action.type === "updateRecord") {
            const values = validateRecordValues(fields, action.values, { partial: true })
            currentValues = { ...currentValues, ...values }
            await tx.dataRecord.update({
              where: { id: record.id },
              data: {
                values: currentValues as Prisma.InputJsonObject,
                version: { increment: 1 },
                updatedById: userId
              }
            })
            await tx.activity.create({
              data: {
                workspaceId: table.base.workspaceId,
                tableId,
                recordId: record.id,
                actorId: userId,
                action: "record.updated",
                payload: jsonObject({ values, automationRuleId: rule.id })
              }
            })
            executed.push({ type: action.type, fieldIds: Object.keys(values) })
          }

          if (action.type === "notify") {
            const recipients = new Set<string>()
            if (action.recipients.includes("actor")) recipients.add(userId)
            if (action.recipients.includes("recordCreator")) recipients.add(current.createdById)
            if (action.recipients.includes("recordUpdater")) recipients.add(current.updatedById)
            const title = renderTemplate(action.title, { record: recordContext(), fields, tableName: table.name })
            const body = action.body ? renderTemplate(action.body, { record: recordContext(), fields, tableName: table.name }) : null
            const notificationResult = await createNotifications(
              {
                userIds: [...recipients],
                actorId: userId,
                workspaceId: table.base.workspaceId,
                tableId,
                recordId: record.id,
                type: "automation.notification",
                title,
                body,
                payload: { automationRuleId: rule.id, trigger }
              },
              tx
            )
            executed.push({ type: action.type, count: notificationResult.count })
          }
        }

        await tx.automationRun.create({
          data: {
            ruleId: rule.id,
            recordId: record.id,
            status: "success",
            result: jsonObject({ actions: executed })
          }
        })
        await tx.activity.create({
          data: {
            workspaceId: table.base.workspaceId,
            tableId,
            recordId: record.id,
            actorId: userId,
            action: "automation.run.completed",
            payload: jsonObject({ ruleId: rule.id, name: rule.name, trigger, actions: executed.map((item) => item.type) })
          }
        })
        return { executed, currentValues }
      })
      startedRecord.values = result.currentValues
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      await prisma.$transaction([
        prisma.automationRun.create({
          data: {
            ruleId: rule.id,
            recordId: record.id,
            status: "failed",
            error: message,
            result: jsonObject({})
          }
        }),
        prisma.activity.create({
          data: {
            workspaceId: table.base.workspaceId,
            tableId,
            recordId: record.id,
            actorId: userId,
            action: "automation.run.failed",
            payload: jsonObject({ ruleId: rule.id, name: rule.name, trigger, error: message })
          }
        })
      ])
    }
  }
}
