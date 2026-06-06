import Papa from "papaparse"
import type { Field, DataRecord } from "@prisma/client"
import { orderFields, type ViewConfig } from "@/server/modules/views/view-query"

type RecordWithValues = Omit<DataRecord, "values"> & { values: Record<string, unknown> }

function optionLabel(field: Field, optionId: string) {
  const config = field.config as { options?: Array<{ id: string; label: string }> }
  return config.options?.find((option) => option.id === optionId)?.label ?? optionId
}

function displayValue(field: Field, value: unknown) {
  if (value === null || value === undefined) return ""
  if (field.type === "singleSelect" && typeof value === "string") return optionLabel(field, value)
  if (field.type === "multiSelect" && Array.isArray(value)) return value.map((item) => optionLabel(field, String(item))).join(", ")
  if (field.type === "checkbox") return value ? "TRUE" : "FALSE"
  if (Array.isArray(value)) return value.join(", ")
  return String(value)
}

export function recordsToCsv(records: RecordWithValues[], fields: Field[], config: ViewConfig) {
  const visibleFields = orderFields(fields, config)
  const rows = records.map((record) => {
    const row: Record<string, string> = {}
    for (const field of visibleFields) {
      row[field.name] = displayValue(field, record.values[field.id])
    }
    return row
  })
  return Papa.unparse(rows, { columns: visibleFields.map((field) => field.name) })
}
