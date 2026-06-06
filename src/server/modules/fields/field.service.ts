import crypto from "node:crypto"
import { z } from "zod"
import { Prisma } from "@prisma/client"
import { createFieldSchema, updateFieldSchema } from "@/server/common/schemas"
import { badRequest } from "@/server/common/errors"
import { jsonObject } from "@/server/common/json"
import { prisma } from "@/server/db/prisma"
import { getFieldWithWorkspace, getTableWithWorkspace } from "@/server/modules/tables/resource"
import { requireTablePermission } from "@/server/modules/tables/table-permissions"
import { fieldDependenciesForDelete } from "@/server/modules/fields/field-dependencies"
import { canManageFieldPolicyForUser } from "@/server/modules/fields/field-visibility"
import { withInferredSemantic } from "@/server/modules/fields/field-semantics"
import { createPermissionActivity } from "@/server/modules/permissions/permission-audit"
import { formulaReferences, validateFormulaExpression } from "@/server/modules/records/formula"

const fieldRoles = ["viewer", "editor", "manager"] as const
type FieldRole = (typeof fieldRoles)[number]
type FieldPolicyInput = {
  readRoles?: FieldRole[] | null
  updateRoles?: FieldRole[] | null
  manageRoles?: FieldRole[] | null
}
type FieldPolicyRow = { role: string; canRead: boolean; canUpdate: boolean; canManage: boolean }
type FieldAuditLike = { name: string; type: string; config: unknown; visibility: string; isRequired: boolean; sortOrder: number }
const delegatedFieldPolicyKeys = new Set(["visibility", "readRoles", "updateRoles", "manageRoles"])
const delegatedSafeFieldStructureKeys = new Set(["name", "visibility", "readRoles", "updateRoles", "manageRoles", "isRequired", "sortOrder"])
const delegatedSafeFieldConfigKeys = new Set(["options"])
const selectFieldTypes = new Set(["singleSelect", "multiSelect"])
const derivedFieldTypes = new Set(["lookup", "rollup", "formula"])

function normalizeConfig(type: string, config: Record<string, unknown>): Prisma.InputJsonValue {
  if (type === "linkRecord") {
    return {
      ...config,
      relationMode: config.relationMode === "one" ? "one" : "many"
    } as Prisma.InputJsonObject
  }
  if (type === "lookup") {
    return {
      ...config,
      relationFieldId: typeof config.relationFieldId === "string" ? config.relationFieldId : "",
      lookupFieldId: typeof config.lookupFieldId === "string" ? config.lookupFieldId : ""
    } as Prisma.InputJsonObject
  }
  if (type === "rollup") {
    return {
      ...config,
      relationFieldId: typeof config.relationFieldId === "string" ? config.relationFieldId : "",
      rollupFieldId: typeof config.rollupFieldId === "string" ? config.rollupFieldId : "",
      rollupFunction: ["count", "countValues", "sum", "avg", "min", "max"].includes(String(config.rollupFunction)) ? String(config.rollupFunction) : "count"
    } as Prisma.InputJsonObject
  }
  if (type === "formula") {
    return {
      ...config,
      formulaExpression: typeof config.formulaExpression === "string" ? config.formulaExpression.trim() : ""
    } as Prisma.InputJsonObject
  }
  if (type !== "singleSelect" && type !== "multiSelect") return config as Prisma.InputJsonObject
  const options = Array.isArray(config.options) ? config.options : []
  if (options.length === 0) {
    return {
      ...config,
      options: [
        { id: "todo", label: "待处理", color: "gray" },
        { id: "doing", label: "进行中", color: "sky" },
        { id: "done", label: "已完成", color: "moss" }
      ]
    }
  }
  return {
    ...config,
    options: options.map((option) => {
      const item = option as { id?: string; label?: string; color?: string }
      return {
        id: item.id || `opt_${crypto.randomUUID().slice(0, 8)}`,
        label: item.label || "选项",
        color: item.color || "gray"
      }
    })
  }
}

function defaultFieldActionRoles(visibility: string) {
  return {
    read: new Set<FieldRole>(visibility === "private" ? ["manager"] : ["viewer", "editor", "manager"]),
    update: new Set<FieldRole>(visibility === "private" ? ["manager"] : ["editor", "manager"]),
    manage: new Set<FieldRole>(["manager"])
  }
}

function rolesFromPolicies(policies: FieldPolicyRow[], visibility: string) {
  if (policies.length === 0) return defaultFieldActionRoles(visibility)
  return {
    read: new Set(policies.filter((policy) => policy.canRead).map((policy) => policy.role as FieldRole)),
    update: new Set(policies.filter((policy) => policy.canUpdate).map((policy) => policy.role as FieldRole)),
    manage: new Set(policies.filter((policy) => policy.canManage).map((policy) => policy.role as FieldRole))
  }
}

function normalizedRoles(roles: Set<FieldRole>) {
  roles.add("manager")
  return roles
}

function fieldAuditSnapshot(field: FieldAuditLike, policies: FieldPolicyRow[]) {
  const roles = rolesFromPolicies(policies, field.visibility)
  return {
    name: field.name,
    type: field.type,
    config: field.config,
    visibility: field.visibility,
    isRequired: field.isRequired,
    sortOrder: field.sortOrder,
    readRoles: [...roles.read],
    updateRoles: [...roles.update],
    manageRoles: [...roles.manage]
  }
}

async function replaceFieldRolePolicies(
  tx: Prisma.TransactionClient,
  fieldId: string,
  visibility: string,
  input: FieldPolicyInput
) {
  if (input.readRoles === undefined && input.updateRoles === undefined && input.manageRoles === undefined) return
  const current = rolesFromPolicies(
    await tx.fieldRolePolicy.findMany({
      where: { fieldId },
      select: { role: true, canRead: true, canUpdate: true, canManage: true }
    }),
    visibility
  )
  await tx.fieldRolePolicy.deleteMany({ where: { fieldId } })
  if (input.readRoles === null || input.updateRoles === null || input.manageRoles === null) return
  const readRoles = normalizedRoles(new Set(input.readRoles ?? [...current.read]))
  const updateRoles = normalizedRoles(new Set(input.updateRoles ?? [...current.update]))
  const manageRoles = normalizedRoles(new Set(input.manageRoles ?? [...current.manage]))
  await tx.fieldRolePolicy.createMany({
    data: fieldRoles.map((role) => ({
      fieldId,
      role,
      canRead: readRoles.has(role),
      canUpdate: updateRoles.has(role) && readRoles.has(role),
      canManage: manageRoles.has(role) && readRoles.has(role)
    }))
  })
}

async function assertLinkedTableInBase(baseId: string, type: string, config?: Record<string, unknown>) {
  if (type !== "linkRecord" || !config?.linkedTableId) return
  const count = await prisma.dataTable.count({ where: { id: String(config.linkedTableId), baseId, deletedAt: null } })
  if (count !== 1) throw badRequest("Linked table must belong to the same base")
}

async function assertLookupConfig(tableId: string, type: string, config?: Record<string, unknown>) {
  if (type !== "lookup") return
  if (!config?.relationFieldId || !config.lookupFieldId) throw badRequest("Lookup field requires relationFieldId and lookupFieldId")
  const relationField = await prisma.field.findFirst({
    where: { id: String(config.relationFieldId), tableId, type: "linkRecord", deletedAt: null }
  })
  if (!relationField) throw badRequest("Lookup relation field must be a linkRecord field in the same table")
  const relationConfig = relationField.config as { linkedTableId?: string }
  if (!relationConfig.linkedTableId) throw badRequest("Lookup relation field is missing linkedTableId")
  const targetField = await prisma.field.findFirst({
    where: { id: String(config.lookupFieldId), tableId: relationConfig.linkedTableId, deletedAt: null }
  })
  if (!targetField) throw badRequest("Lookup target field must belong to the linked table")
  if (targetField.type === "lookup" || targetField.type === "rollup") throw badRequest("Lookup target field cannot be a computed field")
}

async function assertRollupConfig(tableId: string, type: string, config?: Record<string, unknown>) {
  if (type !== "rollup") return
  if (!config?.relationFieldId) throw badRequest("Rollup field requires relationFieldId")
  const functionName = String(config.rollupFunction ?? "count")
  if (!["count", "countValues", "sum", "avg", "min", "max"].includes(functionName)) throw badRequest("Unsupported rollup function")
  const relationField = await prisma.field.findFirst({
    where: { id: String(config.relationFieldId), tableId, type: "linkRecord", deletedAt: null }
  })
  if (!relationField) throw badRequest("Rollup relation field must be a linkRecord field in the same table")
  const relationConfig = relationField.config as { linkedTableId?: string }
  if (!relationConfig.linkedTableId) throw badRequest("Rollup relation field is missing linkedTableId")
  if (functionName === "count") return
  if (!config.rollupFieldId) throw badRequest("Rollup field requires rollupFieldId")
  const targetField = await prisma.field.findFirst({
    where: { id: String(config.rollupFieldId), tableId: relationConfig.linkedTableId, deletedAt: null }
  })
  if (!targetField) throw badRequest("Rollup target field must belong to the linked table")
  if (targetField.type === "lookup" || targetField.type === "rollup") throw badRequest("Rollup target field cannot be a computed field")
  if (["sum", "avg", "min", "max"].includes(functionName) && targetField.type !== "number") throw badRequest("Numeric rollup functions require a number field")
}

async function assertFormulaConfig(tableId: string, type: string, config?: Record<string, unknown>, options?: { fieldId?: string; fieldName?: string }) {
  if (type !== "formula") return
  const expression = typeof config?.formulaExpression === "string" ? config.formulaExpression.trim() : ""
  if (!expression) throw badRequest("Formula field requires formulaExpression")
  validateFormulaExpression(expression)
  const fields = await prisma.field.findMany({ where: { tableId, deletedAt: null }, orderBy: { sortOrder: "asc" } })
  const availableFields = fields.filter((field) => field.id !== options?.fieldId)
  const refs = formulaReferences(expression)
  for (const ref of refs) {
    if (ref === options?.fieldName || ref === options?.fieldId) throw badRequest("Formula field cannot reference itself")
    const field = availableFields.find((item) => item.id === ref || item.name === ref)
    if (!field) throw badRequest(`Formula references unknown field: ${ref}`)
    if (field.type === "formula" || field.type === "lookup") throw badRequest("Formula cannot reference lookup or formula fields")
    if (field.type !== "number" && field.type !== "checkbox" && field.type !== "rollup") {
      throw badRequest(`Formula reference must be numeric: ${field.name}`)
    }
  }
}

async function assertFieldCanBeDeleted(field: Awaited<ReturnType<typeof getFieldWithWorkspace>>) {
  if (field.isPrimary) throw badRequest("Primary field cannot be deleted")
  const tables = await prisma.dataTable.findMany({
    where: { baseId: field.table.baseId, deletedAt: null },
    select: {
      fields: {
        where: { deletedAt: null },
        select: { id: true, name: true, type: true, tableId: true, config: true }
      }
    }
  })
  const dependencies = fieldDependenciesForDelete(field, tables.flatMap((table) => table.fields))
  if (dependencies.length === 0) return
  const names = dependencies.slice(0, 3).map((dependency) => `${dependency.fieldName} (${dependency.fieldType})`)
  const suffix = dependencies.length > names.length ? ` and ${dependencies.length - names.length} more` : ""
  throw badRequest(`Field is used by ${names.join(", ")}${suffix}. Remove dependent computed fields before deleting it.`)
}

async function assertDelegatedRenameIsSafe(field: Awaited<ReturnType<typeof getFieldWithWorkspace>>, input: z.infer<typeof updateFieldSchema>) {
  if (input.name === undefined || input.name === field.name) return
  const tables = await prisma.dataTable.findMany({
    where: { baseId: field.table.baseId, deletedAt: null },
    select: {
      fields: {
        where: { deletedAt: null },
        select: { id: true, name: true, type: true, tableId: true, config: true }
      }
    }
  })
  const dependencies = fieldDependenciesForDelete(field, tables.flatMap((table) => table.fields))
  if (dependencies.length === 0) return
  const names = dependencies.slice(0, 3).map((dependency) => `${dependency.fieldName} (${dependency.fieldType})`)
  const suffix = dependencies.length > names.length ? ` and ${dependencies.length - names.length} more` : ""
  throw badRequest(`该字段被 ${names.join(", ")}${suffix} 使用，只有表管理者可以改名。`)
}

function isDelegatedFieldPolicyUpdate(input: z.infer<typeof updateFieldSchema>) {
  const keys = Object.keys(input)
  return keys.length > 0 && keys.every((key) => delegatedFieldPolicyKeys.has(key))
}

function isDelegatedSafeFieldConfigUpdate(field: Awaited<ReturnType<typeof getFieldWithWorkspace>>, config: unknown) {
  if (!selectFieldTypes.has(field.type)) return false
  if (!config || typeof config !== "object" || Array.isArray(config)) return false
  const keys = Object.keys(config)
  return keys.length > 0 && keys.every((key) => delegatedSafeFieldConfigKeys.has(key)) && Array.isArray((config as { options?: unknown }).options)
}

function isDelegatedSafeFieldStructureUpdate(field: Awaited<ReturnType<typeof getFieldWithWorkspace>>, input: z.infer<typeof updateFieldSchema>) {
  const keys = Object.keys(input)
  if (keys.length === 0 || !keys.every((key) => delegatedSafeFieldStructureKeys.has(key) || key === "config")) return false
  if (input.isRequired !== undefined && derivedFieldTypes.has(field.type)) return false
  if (input.config !== undefined && !isDelegatedSafeFieldConfigUpdate(field, input.config)) return false
  return true
}

async function requireFieldUpdatePermission(userId: string, field: Awaited<ReturnType<typeof getFieldWithWorkspace>>, input: z.infer<typeof updateFieldSchema>) {
  try {
    await requireTablePermission(userId, field.tableId, "manage")
    return
  } catch (error) {
    if ((isDelegatedFieldPolicyUpdate(input) || isDelegatedSafeFieldStructureUpdate(field, input)) && (await canManageFieldPolicyForUser(userId, field))) {
      await assertDelegatedRenameIsSafe(field, input)
      return
    }
    throw error
  }
}

export async function createField(userId: string, tableId: string, input: z.infer<typeof createFieldSchema>) {
  const table = await getTableWithWorkspace(tableId)
  await requireTablePermission(userId, tableId, "manage")
  await assertLinkedTableInBase(table.baseId, input.type, input.config)
  await assertLookupConfig(tableId, input.type, input.config)
  await assertRollupConfig(tableId, input.type, input.config)
  await assertFormulaConfig(tableId, input.type, input.config, { fieldName: input.name })
  const count = await prisma.field.count({ where: { tableId } })
  return prisma.$transaction(async (tx) => {
    const field = await tx.field.create({
      data: {
        tableId,
        name: input.name,
        type: input.type,
        config: withInferredSemantic(input.name, input.type, normalizeConfig(input.type, input.config) as Prisma.InputJsonObject),
        visibility: input.visibility,
        isRequired: derivedFieldTypes.has(input.type) ? false : input.isRequired,
        sortOrder: (count + 1) * 1000,
        createdById: userId
      }
    })
    await replaceFieldRolePolicies(tx, field.id, field.visibility, {
      readRoles: input.readRoles,
      updateRoles: input.updateRoles,
      manageRoles: input.manageRoles
    })
    const policies = await tx.fieldRolePolicy.findMany({
      where: { fieldId: field.id },
      select: { role: true, canRead: true, canUpdate: true, canManage: true },
      orderBy: { role: "asc" }
    })
    await createPermissionActivity(tx, {
      workspaceId: table.base.workspaceId,
      tableId,
      actorId: userId,
      action: "field.created",
      payload: jsonObject({
        fieldId: field.id,
        name: field.name,
        type: field.type,
        visibility: field.visibility,
        readRoles: input.readRoles,
        updateRoles: input.updateRoles,
        manageRoles: input.manageRoles,
        before: null,
        after: fieldAuditSnapshot(field, policies)
      })
    })
    return tx.field.findUniqueOrThrow({ where: { id: field.id }, include: { rolePolicies: { orderBy: { role: "asc" } } } })
  })
}

export async function updateField(userId: string, fieldId: string, input: z.infer<typeof updateFieldSchema>) {
  const field = await getFieldWithWorkspace(fieldId)
  await requireFieldUpdatePermission(userId, field, input)
  if (field.isPrimary && input.name === "") throw badRequest("Primary field name cannot be empty")
  if (input.config) await assertLinkedTableInBase(field.table.baseId, field.type, input.config)
  if (input.config) await assertLookupConfig(field.tableId, field.type, input.config)
  if (input.config) await assertRollupConfig(field.tableId, field.type, input.config)
  if (input.config) await assertFormulaConfig(field.tableId, field.type, input.config, { fieldId, fieldName: input.name ?? field.name })
  return prisma.$transaction(async (tx) => {
    const beforePolicies = await tx.fieldRolePolicy.findMany({
      where: { fieldId },
      select: { role: true, canRead: true, canUpdate: true, canManage: true },
      orderBy: { role: "asc" }
    })
    const updated = await tx.field.update({
      where: { id: fieldId },
      data: {
        name: input.name,
        config: input.config ? withInferredSemantic(input.name ?? field.name, field.type, normalizeConfig(field.type, input.config) as Prisma.InputJsonObject) : undefined,
        visibility: input.visibility,
        isRequired: derivedFieldTypes.has(field.type) ? false : input.isRequired,
        sortOrder: input.sortOrder
      },
      include: { rolePolicies: { orderBy: { role: "asc" } } }
    })
    await replaceFieldRolePolicies(tx, fieldId, input.visibility ?? field.visibility, {
      readRoles: input.readRoles,
      updateRoles: input.updateRoles,
      manageRoles: input.manageRoles
    })
    const afterPolicies = await tx.fieldRolePolicy.findMany({
      where: { fieldId },
      select: { role: true, canRead: true, canUpdate: true, canManage: true },
      orderBy: { role: "asc" }
    })
    await createPermissionActivity(tx, {
      workspaceId: field.table.base.workspaceId,
      tableId: field.tableId,
      actorId: userId,
      action: "field.updated",
      payload: jsonObject({
        fieldId,
        ...input,
        before: fieldAuditSnapshot(field, beforePolicies),
        after: fieldAuditSnapshot(updated, afterPolicies)
      })
    })
    if (input.readRoles === undefined && input.updateRoles === undefined && input.manageRoles === undefined) return updated
    return tx.field.findUniqueOrThrow({ where: { id: fieldId }, include: { rolePolicies: { orderBy: { role: "asc" } } } })
  })
}

export async function deleteField(userId: string, fieldId: string) {
  const field = await getFieldWithWorkspace(fieldId)
  await requireTablePermission(userId, field.tableId, "manage")
  await assertFieldCanBeDeleted(field)

  await prisma.$transaction(async (tx) => {
    await tx.field.update({ where: { id: fieldId }, data: { deletedAt: new Date() } })
    const views = await tx.view.findMany({ where: { tableId: field.tableId, deletedAt: null } })
    for (const view of views) {
      const config = view.config as {
        hiddenFieldIds?: string[]
        fieldOrder?: string[]
        fieldWidths?: Record<string, number>
        filters?: { conditions?: Array<{ fieldId: string }> }
        sorts?: Array<{ fieldId: string }>
      }
      const nextWidths = { ...(config.fieldWidths ?? {}) }
      delete nextWidths[fieldId]
      await tx.view.update({
        where: { id: view.id },
        data: {
          config: {
            ...config,
            hiddenFieldIds: (config.hiddenFieldIds ?? []).filter((id) => id !== fieldId),
            fieldOrder: (config.fieldOrder ?? []).filter((id) => id !== fieldId),
            fieldWidths: nextWidths,
            filters: {
              ...(config.filters ?? { operator: "and" }),
              conditions: (config.filters?.conditions ?? []).filter((condition) => condition.fieldId !== fieldId)
            },
            sorts: (config.sorts ?? []).filter((sort) => sort.fieldId !== fieldId)
          }
        }
      })
    }
    await tx.activity.create({
      data: {
        workspaceId: field.table.base.workspaceId,
        tableId: field.tableId,
        actorId: userId,
        action: "field.deleted",
        payload: { fieldId, name: field.name, type: field.type } as Prisma.InputJsonObject
      }
    })
  })

  return { ok: true }
}
