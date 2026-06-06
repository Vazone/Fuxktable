import { z } from "zod"
import { Prisma, type DataRecord, type Field } from "@prisma/client"
import { recordOption } from "@/lib/record-title"
import { badRequest, conflict, notFound } from "@/server/common/errors"
import { batchCreateRecordsSchema, batchDeleteRecordsSchema, batchUpdateRecordsSchema, createRecordSchema, updateRecordSchema } from "@/server/common/schemas"
import { jsonObject } from "@/server/common/json"
import { prisma } from "@/server/db/prisma"
import { getRecordWithWorkspace, getTableWithWorkspace } from "@/server/modules/tables/resource"
import { requireTablePermission } from "@/server/modules/tables/table-permissions"
import { validateRecordValues } from "@/server/modules/fields/field-values"
import { stripRecordValuesForFields, stripRecordsValuesForFields, visibleFieldsForUser, writableFieldsForUser } from "@/server/modules/fields/field-visibility"
import { applyViewQuery, type ViewConfig } from "@/server/modules/views/view-query"
import { normalizeViewConfigForFields } from "@/server/modules/views/view-normalization"
import { runRecordAutomations } from "@/server/modules/automations/automation.service"
import { applyComputedValues, computedFieldDependencies } from "@/server/modules/records/computed-values"
import { applyOwnerScopeForCreate, assertOwnerFieldNotChangedByScopedUser, recordWhereForUser, requireRecordScope } from "@/server/modules/records/record-permissions"
import { requireViewVisible, visibleViewWhere } from "@/server/modules/views/view-permissions"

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

type RecordWithValues = Omit<DataRecord, "values"> & { values: Record<string, unknown> }

export async function withComputedValues(tableId: string, fields: Field[], records: RecordWithValues[], options?: { userId?: string }) {
  const dependencies = computedFieldDependencies(fields, records)
  const hasLocalComputedFields = fields.some((field) => field.type === "formula")
  if (dependencies.size === 0 && !hasLocalComputedFields) return records

  const fieldsByTable = new Map<string, Field[]>([[tableId, fields]])
  const recordsByTable = new Map<string, Map<string, RecordWithValues>>()

  await Promise.all(
    [...dependencies.entries()].map(async ([linkedTableId, ids]) => {
      let linkedWhere: Prisma.DataRecordWhereInput | null = { tableId: linkedTableId, id: { in: [...ids] }, deletedAt: null }
      if (options?.userId && ids.size > 0) {
        try {
          linkedWhere = { ...(await recordWhereForUser(options.userId, linkedTableId, "read")), id: { in: [...ids] } }
        } catch {
          linkedWhere = null
        }
      }
      const [linkedFields, linkedRecords] = await Promise.all([
        activeFields(linkedTableId),
        ids.size > 0 && linkedWhere
          ? prisma.dataRecord.findMany({
              where: linkedWhere,
              orderBy: { createdAt: "asc" }
            })
          : Promise.resolve([])
      ])
      fieldsByTable.set(linkedTableId, linkedFields)
      recordsByTable.set(linkedTableId, new Map(linkedRecords.map((record) => [record.id, { ...record, values: asValues(record.values) }])))
    })
  )

  return applyComputedValues({ fields, records, fieldsByTable, recordsByTable })
}

export async function listRecords(
  userId: string,
  tableId: string,
  options: { viewId?: string | null; page: number; pageSize: number }
) {
  const recordWhere = await recordWhereForUser(userId, tableId, "read")

  const [fields, view, records] = await Promise.all([
    activeFields(tableId),
    options.viewId
      ? requireViewVisible(userId, options.viewId).then((view) => (view.tableId === tableId ? view : null))
      : prisma.view.findFirst({ where: { tableId, ...visibleViewWhere(userId) }, orderBy: { sortOrder: "asc" } }),
    prisma.dataRecord.findMany({
      where: recordWhere,
      orderBy: { createdAt: "asc" }
    })
  ])
  if (options.viewId && !view) throw notFound("View not found")
  const visibleFields = await visibleFieldsForUser(userId, tableId, fields)

  const config = normalizeViewConfigForFields((view?.config ?? {}) as ViewConfig, visibleFields)
  const normalized = await withComputedValues(tableId, fields, records.map((record) => ({ ...record, values: asValues(record.values) })), { userId })
  const queried = applyViewQuery(normalized, config)
  const start = (options.page - 1) * options.pageSize
  const items = stripRecordsValuesForFields(queried.slice(start, start + options.pageSize), visibleFields)

  return {
    items,
    fields: visibleFields,
    view,
    page: options.page,
    pageSize: options.pageSize,
    total: queried.length
  }
}

export async function listRecordOptions(
  userId: string,
  tableId: string,
  options: { q?: string | null; limit: number }
) {
  const table = await getTableWithWorkspace(tableId)
  const recordWhere = await recordWhereForUser(userId, tableId, "read")
  const [fields, records] = await Promise.all([
    activeFields(tableId),
    prisma.dataRecord.findMany({
      where: recordWhere,
      orderBy: { createdAt: "asc" }
    })
  ])
  const visibleFields = await visibleFieldsForUser(userId, tableId, fields)
  const query = options.q?.trim().toLowerCase()
  const items = records
    .map((record) => recordOption(stripRecordValuesForFields({ id: record.id, values: asValues(record.values) } as RecordWithValues, visibleFields), visibleFields))
    .filter((item) => {
      if (!query) return true
      return [item.id, item.label, item.subtitle ?? ""].some((value) => value.toLowerCase().includes(query))
    })

  return {
    table: { id: table.id, name: table.name },
    items: items.slice(0, options.limit),
    total: items.length
  }
}

export async function createRecord(userId: string, tableId: string, input: z.infer<typeof createRecordSchema>) {
  const table = await getTableWithWorkspace(tableId)
  await requireTablePermission(userId, tableId, "update")
  const fields = await activeFields(tableId)
  const [visibleFields, writableFields] = await Promise.all([visibleFieldsForUser(userId, tableId, fields), writableFieldsForUser(userId, tableId, fields)])
  const values = await applyOwnerScopeForCreate(userId, tableId, validateRecordValues(writableFields, input.values))

  const record = await prisma.$transaction(async (tx) => {
    const record = await tx.dataRecord.create({
      data: {
        tableId,
        values: values as Prisma.InputJsonObject,
        createdById: userId,
        updatedById: userId
      }
    })
    await tx.activity.create({
      data: {
        workspaceId: table.base.workspaceId,
        tableId,
        recordId: record.id,
        actorId: userId,
        action: "record.created",
        payload: { values } as Prisma.InputJsonObject
      }
    })
    return record
  })
  await runRecordAutomations(userId, tableId, "record.created", record)
  const [computed] = await withComputedValues(tableId, fields as Field[], [{ ...record, values: asValues(record.values) }], { userId })
  return stripRecordValuesForFields((computed ?? record) as RecordWithValues, visibleFields)
}

function assertUniqueIds(ids: string[]) {
  if (new Set(ids).size !== ids.length) throw badRequest("Duplicate record ids are not allowed")
}

export async function batchCreateRecords(userId: string, tableId: string, input: z.infer<typeof batchCreateRecordsSchema>) {
  const table = await getTableWithWorkspace(tableId)
  await requireTablePermission(userId, tableId, "update")
  const fields = await activeFields(tableId)
  const [visibleFields, writableFields] = await Promise.all([visibleFieldsForUser(userId, tableId, fields), writableFieldsForUser(userId, tableId, fields)])
  const valueList = await Promise.all(input.records.map((record) => applyOwnerScopeForCreate(userId, tableId, validateRecordValues(writableFields, record.values))))

  const records = await prisma.$transaction(async (tx) => {
    const created: DataRecord[] = []
    for (const values of valueList) {
      created.push(
        await tx.dataRecord.create({
          data: {
            tableId,
            values: values as Prisma.InputJsonObject,
            createdById: userId,
            updatedById: userId
          }
        })
      )
    }
    await tx.activity.create({
      data: {
        workspaceId: table.base.workspaceId,
        tableId,
        actorId: userId,
        action: "record.batch.created",
        payload: jsonObject({ count: created.length, recordIds: created.map((record) => record.id) })
      }
    })
    return created
  })

  for (const record of records) {
    await runRecordAutomations(userId, tableId, "record.created", record)
  }
  const computed = await withComputedValues(tableId, fields as Field[], records.map((record) => ({ ...record, values: asValues(record.values) })), { userId })
  return { records: stripRecordsValuesForFields(computed, visibleFields), count: records.length }
}

export async function batchUpdateRecords(userId: string, tableId: string, input: z.infer<typeof batchUpdateRecordsSchema>) {
  const table = await getTableWithWorkspace(tableId)
  await requireTablePermission(userId, tableId, "update")
  const ids = input.records.map((record) => record.id)
  assertUniqueIds(ids)
  const recordWhere = await recordWhereForUser(userId, tableId, "update")
  const [fields, existingRecords] = await Promise.all([
    activeFields(tableId),
    prisma.dataRecord.findMany({ where: { ...recordWhere, id: { in: ids } } })
  ])
  const [visibleFields, writableFields] = await Promise.all([visibleFieldsForUser(userId, tableId, fields), writableFieldsForUser(userId, tableId, fields)])
  if (existingRecords.length !== ids.length) throw notFound("One or more records were not found")
  const existingById = new Map(existingRecords.map((record) => [record.id, record]))
  const updates = await Promise.all(input.records.map(async (inputRecord) => {
    const existing = existingById.get(inputRecord.id)
    if (!existing) throw notFound("Record not found")
    if (inputRecord.version && inputRecord.version !== existing.version) {
      throw conflict(`Record ${inputRecord.id} has been updated by another request`)
    }
    await assertOwnerFieldNotChangedByScopedUser(userId, tableId, inputRecord.values)
    const values = validateRecordValues(writableFields, inputRecord.values, { partial: true })
    return {
      id: inputRecord.id,
      values,
      nextValues: { ...asValues(existing.values), ...values }
    }
  }))

  const records = await prisma.$transaction(async (tx) => {
    const updated: DataRecord[] = []
    for (const item of updates) {
      updated.push(
        await tx.dataRecord.update({
          where: { id: item.id },
          data: {
            values: item.nextValues as Prisma.InputJsonObject,
            version: { increment: 1 },
            updatedById: userId
          }
        })
      )
    }
    await tx.activity.create({
      data: {
        workspaceId: table.base.workspaceId,
        tableId,
        actorId: userId,
        action: "record.batch.updated",
        payload: jsonObject({ count: updated.length, recordIds: updated.map((record) => record.id) })
      }
    })
    return updated
  })

  for (const record of records) {
    await runRecordAutomations(userId, tableId, "record.updated", record)
  }
  const computed = await withComputedValues(tableId, fields as Field[], records.map((record) => ({ ...record, values: asValues(record.values) })), { userId })
  return { records: stripRecordsValuesForFields(computed, visibleFields), count: records.length }
}

export async function batchDeleteRecords(userId: string, tableId: string, input: z.infer<typeof batchDeleteRecordsSchema>) {
  const table = await getTableWithWorkspace(tableId)
  await requireTablePermission(userId, tableId, "delete")
  assertUniqueIds(input.ids)
  const records = await prisma.dataRecord.findMany({
    where: { ...(await recordWhereForUser(userId, tableId, "delete")), id: { in: input.ids } }
  })
  if (records.length !== input.ids.length) throw notFound("One or more records were not found")
  await prisma.$transaction(async (tx) => {
    await tx.dataRecord.updateMany({
      where: { tableId, id: { in: input.ids }, deletedAt: null },
      data: { deletedAt: new Date(), updatedById: userId }
    })
    await tx.activity.create({
      data: {
        workspaceId: table.base.workspaceId,
        tableId,
        actorId: userId,
        action: "record.batch.deleted",
        payload: jsonObject({ count: input.ids.length, recordIds: input.ids })
      }
    })
  })
  return { ok: true, count: input.ids.length, ids: input.ids }
}

export async function updateRecord(userId: string, recordId: string, input: z.infer<typeof updateRecordSchema>) {
  const record = await getRecordWithWorkspace(recordId)
  await requireRecordScope(userId, record, "update")
  if (input.version && input.version !== record.version) {
    throw conflict("Record has been updated by another request")
  }
  const fields = await activeFields(record.tableId)
  const [visibleFields, writableFields] = await Promise.all([visibleFieldsForUser(userId, record.tableId, fields), writableFieldsForUser(userId, record.tableId, fields)])
  await assertOwnerFieldNotChangedByScopedUser(userId, record.tableId, input.values)
  const values = validateRecordValues(writableFields, input.values, { partial: true })
  const nextValues = { ...asValues(record.values), ...values }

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
        action: "record.updated",
        payload: { values } as Prisma.InputJsonObject
      }
    })
    return updated
  })
  await runRecordAutomations(userId, record.tableId, "record.updated", updated)
  const [computed] = await withComputedValues(record.tableId, fields as Field[], [{ ...updated, values: asValues(updated.values) }], { userId })
  return stripRecordValuesForFields((computed ?? updated) as RecordWithValues, visibleFields)
}

export async function deleteRecord(userId: string, recordId: string) {
  const record = await getRecordWithWorkspace(recordId)
  await requireRecordScope(userId, record, "delete")
  await prisma.$transaction(async (tx) => {
    await tx.dataRecord.update({
      where: { id: recordId },
      data: { deletedAt: new Date(), updatedById: userId }
    })
    await tx.activity.create({
      data: {
        workspaceId: record.table.base.workspaceId,
        tableId: record.tableId,
        recordId,
        actorId: userId,
        action: "record.deleted",
        payload: { values: asValues(record.values) } as Prisma.InputJsonObject
      }
    })
  })
  return { ok: true }
}

export async function recordsForExport(userId: string, viewId: string) {
  const view = await requireViewVisible(userId, viewId)
  const recordWhere = await recordWhereForUser(userId, view.tableId, "export")
  const fields = await activeFields(view.tableId)
  const visibleFields = await visibleFieldsForUser(userId, view.tableId, fields)
  const records = await prisma.dataRecord.findMany({ where: recordWhere, orderBy: { createdAt: "asc" } })
  const queried = applyViewQuery(
    await withComputedValues(view.tableId, fields as Field[], records.map((record) => ({ ...record, values: asValues(record.values) })), { userId }),
    normalizeViewConfigForFields(view.config as ViewConfig, visibleFields)
  )
  return { view, table: view.table, fields: visibleFields as Field[], records: stripRecordsValuesForFields(queried, visibleFields) }
}
