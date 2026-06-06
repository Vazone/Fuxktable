import { z } from "zod"
import { Prisma, type DataRecord, type Field } from "@prisma/client"
import { badRequest, conflict, notFound } from "@/server/common/errors"
import { jsonObject } from "@/server/common/json"
import { approvalTransitionSchema } from "@/server/common/schemas"
import { prisma } from "@/server/db/prisma"
import { validateFieldValue } from "@/server/modules/fields/field-values"
import { stripRecordValuesForFields, visibleFieldsForUser } from "@/server/modules/fields/field-visibility"
import { runRecordAutomations } from "@/server/modules/automations/automation.service"
import { requireRecordScope } from "@/server/modules/records/record-permissions"
import { withComputedValues } from "@/server/modules/records/record.service"
import { getRecordWithWorkspace } from "@/server/modules/tables/resource"
import { approvalActivityByAction, nextApprovalState, type ApprovalState } from "@/server/modules/workflows/approval-state"

type ApprovalTransitionInput = z.infer<typeof approvalTransitionSchema>
type SelectOption = { id: string; label: string; color?: string }
type ApprovalFieldConfig = {
  options?: SelectOption[]
  semantic?: {
    role?: string
    stateModel?: { id?: string }
  }
}

const stateLabelAliases: Record<ApprovalState, string[]> = {
  draft: ["草稿", "待提交", "未提交", "draft"],
  review: ["审批中", "待审批", "审核中", "待审核", "review"],
  approved: ["已通过", "通过", "同意", "已审批", "approved"],
  rejected: ["已驳回", "驳回", "拒绝", "rejected"]
}

function asValues(value: unknown): Record<string, unknown> {
  if (value && typeof value === "object" && !Array.isArray(value)) return value as Record<string, unknown>
  return {}
}

async function activeFields(tableId: string) {
  return prisma.field.findMany({
    where: { tableId, deletedAt: null },
    orderBy: { sortOrder: "asc" }
  })
}

function configOf(field: Field): ApprovalFieldConfig {
  return field.config && typeof field.config === "object" && !Array.isArray(field.config) ? (field.config as ApprovalFieldConfig) : {}
}

function normalizeLabel(value: string) {
  return value.trim().toLocaleLowerCase().replace(/\s+/g, "")
}

function stateFromOption(option: SelectOption): ApprovalState | null {
  if (option.id === "draft" || option.id === "review" || option.id === "approved" || option.id === "rejected") return option.id
  const label = normalizeLabel(option.label)
  for (const [state, aliases] of Object.entries(stateLabelAliases) as Array<[ApprovalState, string[]]>) {
    if (aliases.some((alias) => label === normalizeLabel(alias))) return state
  }
  return null
}

export function isApprovalField(field: Field) {
  if (field.type !== "singleSelect") return false
  const config = configOf(field)
  return config.semantic?.role === "approvalState" || config.semantic?.stateModel?.id === "approvalState" || field.name.includes("审批")
}

function resolveApprovalField(fields: Field[]) {
  const field = fields.find(isApprovalField)
  if (!field) throw notFound("Approval state field was not found")
  return field
}

export function approvalOptions(field: Field) {
  return configOf(field).options ?? []
}

export function approvalStateFromValue(field: Field, value: unknown): ApprovalState | null {
  if (value === null || value === undefined || value === "") return null
  if (typeof value !== "string") throw badRequest("Approval state must be a select option")
  const option = approvalOptions(field).find((item) => item.id === value)
  const state = option ? stateFromOption(option) : stateFromOption({ id: value, label: value })
  if (!state) throw badRequest(`Unsupported approval state: ${value}`)
  return state
}

export function approvalOptionIdsForState(field: Field, state: ApprovalState) {
  return approvalOptions(field).filter((item) => stateFromOption(item) === state).map((item) => item.id)
}

function approvalOptionForState(field: Field, state: ApprovalState) {
  const option = approvalOptions(field).find((item) => stateFromOption(item) === state)
  if (!option) throw badRequest(`Approval field is missing ${state} option`)
  return option
}

export async function transitionApprovalRecord(userId: string, recordId: string, input: ApprovalTransitionInput) {
  const record = await getRecordWithWorkspace(recordId)
  await requireRecordScope(userId, record, "update")
  if (input.version && input.version !== record.version) {
    throw conflict("Record has been updated by another request")
  }

  const fields = await activeFields(record.tableId)
  const visibleFields = await visibleFieldsForUser(userId, record.tableId, fields)
  const approvalField = resolveApprovalField(visibleFields)
  const currentValues = asValues(record.values)
  const currentState = approvalStateFromValue(approvalField, currentValues[approvalField.id])
  const transition = nextApprovalState(currentState, input.action)
  const targetOption = approvalOptionForState(approvalField, transition.to)
  const targetValue = validateFieldValue(approvalField, targetOption.id)
  const nextValues = { ...currentValues, [approvalField.id]: targetValue }

  const updated = await prisma.$transaction(async (tx) => {
    const updated = await tx.dataRecord.update({
      where: { id: recordId },
      data: {
        values: nextValues as Prisma.InputJsonObject,
        version: { increment: 1 },
        updatedById: userId
      }
    })
    await tx.activity.create({
      data: {
        workspaceId: record.table.base.workspaceId,
        tableId: record.tableId,
        recordId,
        actorId: userId,
        action: approvalActivityByAction[input.action],
        payload: jsonObject({
          fieldId: approvalField.id,
          fieldName: approvalField.name,
          from: transition.from,
          to: transition.to,
          fromValue: currentValues[approvalField.id] ?? null,
          toValue: targetValue,
          comment: input.comment
        })
      }
    })
    return updated
  })

  await runRecordAutomations(userId, record.tableId, "record.updated", updated)
  const [computed] = await withComputedValues(record.tableId, fields, [{ ...updated, values: asValues(updated.values) } as DataRecord & { values: Record<string, unknown> }], { userId })
  return stripRecordValuesForFields((computed ?? updated) as Omit<DataRecord, "values"> & { values: Record<string, unknown> }, visibleFields)
}
