import type { DataRecord, Field } from "@prisma/client"
import { plainFieldValueText } from "@/lib/record-title"
import { evaluateFormula } from "@/server/modules/records/formula"

type FieldLike = Pick<Field, "id" | "name" | "type" | "config" | "sortOrder">
type RecordWithValues = Omit<DataRecord, "values"> & { values: Record<string, unknown> }

function configObject(field: FieldLike) {
  return field.config && typeof field.config === "object" && !Array.isArray(field.config) ? field.config as Record<string, unknown> : {}
}

function stringConfig(field: FieldLike, key: string) {
  const value = configObject(field)[key]
  return typeof value === "string" && value ? value : undefined
}

function linkedRecordIds(record: RecordWithValues, relationFieldId: string) {
  const value = record.values[relationFieldId]
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string" && item.length > 0) : []
}

function rollupFunction(field: FieldLike) {
  const value = stringConfig(field, "rollupFunction")
  if (value === "countValues" || value === "sum" || value === "avg" || value === "min" || value === "max") return value
  return "count"
}

function isEmpty(value: unknown) {
  return value === null || value === undefined || value === "" || (Array.isArray(value) && value.length === 0)
}

function numericValues(values: unknown[]) {
  return values
    .flatMap((value) => (Array.isArray(value) ? value : [value]))
    .map((value) => Number(value))
    .filter((value) => Number.isFinite(value))
}

function aggregateValues(functionName: ReturnType<typeof rollupFunction>, linkedRecords: RecordWithValues[], targetField?: FieldLike) {
  if (functionName === "count") return linkedRecords.length
  if (!targetField) return null
  const rawValues = linkedRecords.map((record) => record.values[targetField.id]).filter((value) => !isEmpty(value))
  if (functionName === "countValues") return rawValues.length
  const numbers = numericValues(rawValues)
  if (numbers.length === 0) return null
  if (functionName === "sum") return numbers.reduce((sum, value) => sum + value, 0)
  if (functionName === "avg") return numbers.reduce((sum, value) => sum + value, 0) / numbers.length
  if (functionName === "min") return Math.min(...numbers)
  if (functionName === "max") return Math.max(...numbers)
  return null
}

export function computedFieldDependencies(fields: FieldLike[], records: RecordWithValues[]) {
  const fieldById = new Map(fields.map((field) => [field.id, field]))
  const dependencies = new Map<string, Set<string>>()

  for (const field of fields) {
    if (field.type !== "lookup" && field.type !== "rollup") continue
    const relationField = fieldById.get(stringConfig(field, "relationFieldId") ?? "")
    if (!relationField || relationField.type !== "linkRecord") continue
    const linkedTableId = stringConfig(relationField, "linkedTableId")
    if (!linkedTableId) continue
    const ids = dependencies.get(linkedTableId) ?? new Set<string>()
    for (const record of records) {
      for (const id of linkedRecordIds(record, relationField.id)) ids.add(id)
    }
    dependencies.set(linkedTableId, ids)
  }

  return dependencies
}

export function lookupFieldDependencies(fields: FieldLike[], records: RecordWithValues[]) {
  return computedFieldDependencies(fields, records)
}

export function applyComputedValues({
  fields,
  records,
  fieldsByTable,
  recordsByTable
}: {
  fields: FieldLike[]
  records: RecordWithValues[]
  fieldsByTable: Map<string, FieldLike[]>
  recordsByTable: Map<string, Map<string, RecordWithValues>>
}) {
  const fieldById = new Map(fields.map((field) => [field.id, field]))
  const lookupFields = fields.filter((field) => field.type === "lookup")
  const rollupFields = fields.filter((field) => field.type === "rollup")
  const formulaFields = fields.filter((field) => field.type === "formula")
  if (lookupFields.length === 0 && rollupFields.length === 0 && formulaFields.length === 0) return records

  return records.map((record) => {
    const values = { ...record.values }
    for (const lookupField of lookupFields) {
      const relationField = fieldById.get(stringConfig(lookupField, "relationFieldId") ?? "")
      const lookupFieldId = stringConfig(lookupField, "lookupFieldId")
      if (!relationField || relationField.type !== "linkRecord" || !lookupFieldId) {
        values[lookupField.id] = []
        continue
      }
      const linkedTableId = stringConfig(relationField, "linkedTableId")
      const targetFields = linkedTableId ? fieldsByTable.get(linkedTableId) ?? [] : []
      const targetField = targetFields.find((field) => field.id === lookupFieldId)
      const linkedRecords = linkedTableId ? recordsByTable.get(linkedTableId) : undefined
      if (!targetField || !linkedRecords) {
        values[lookupField.id] = []
        continue
      }
      values[lookupField.id] = linkedRecordIds(record, relationField.id)
        .map((recordId) => linkedRecords.get(recordId))
        .filter((item): item is RecordWithValues => Boolean(item))
        .map((linkedRecord) => plainFieldValueText(targetField, linkedRecord.values[targetField.id]).trim())
        .filter(Boolean)
    }
    for (const rollupField of rollupFields) {
      const relationField = fieldById.get(stringConfig(rollupField, "relationFieldId") ?? "")
      if (!relationField || relationField.type !== "linkRecord") {
        values[rollupField.id] = null
        continue
      }
      const linkedTableId = stringConfig(relationField, "linkedTableId")
      const targetFields = linkedTableId ? fieldsByTable.get(linkedTableId) ?? [] : []
      const targetFieldId = stringConfig(rollupField, "rollupFieldId")
      const targetField = targetFields.find((field) => field.id === targetFieldId)
      const linkedRecords = linkedTableId ? recordsByTable.get(linkedTableId) : undefined
      if (!linkedRecords) {
        values[rollupField.id] = null
        continue
      }
      const selectedRecords = linkedRecordIds(record, relationField.id)
        .map((recordId) => linkedRecords.get(recordId))
        .filter((item): item is RecordWithValues => Boolean(item))
      values[rollupField.id] = aggregateValues(rollupFunction(rollupField), selectedRecords, targetField)
    }
    for (const formulaField of formulaFields) {
      const expression = stringConfig(formulaField, "formulaExpression")
      if (!expression) {
        values[formulaField.id] = null
        continue
      }
      try {
        values[formulaField.id] = evaluateFormula(expression, (reference) => {
          const referencedField = fields.find((field) => field.id === reference || field.name === reference)
          return referencedField ? values[referencedField.id] : null
        })
      } catch {
        values[formulaField.id] = null
      }
    }
    return { ...record, values }
  })
}

export function applyLookupValues(input: Parameters<typeof applyComputedValues>[0]) {
  return applyComputedValues(input)
}
