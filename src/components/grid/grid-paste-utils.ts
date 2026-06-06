import { normalizeValue } from "@/components/grid/grid-field-utils"
import type { DataRecord, Field } from "@/lib/types"

export interface GridPastePlan {
  records: Array<{ id: string; version: number; values: Record<string, unknown> }>
  optimisticValues: Map<string, Record<string, unknown>>
  rowsUsed: number
  cellsUsed: number
}

export function parseClipboardTable(text: string) {
  const rows = text.replace(/\r/g, "").split("\n")
  if (rows[rows.length - 1] === "") rows.pop()
  return rows.map((row) => row.split("\t"))
}

function optionValue(field: Field, raw: string) {
  const value = raw.trim()
  const option = field.config.options?.find((item) => item.id === value || item.label === value)
  return option?.id ?? value
}

function normalizePastedValue(field: Field, raw: string) {
  if (field.type === "singleSelect") return raw.trim() ? optionValue(field, raw) : null
  if (field.type === "multiSelect") {
    if (!raw.trim()) return []
    return raw
      .split(/[,，]/)
      .map((item) => optionValue(field, item))
      .filter(Boolean)
  }
  return normalizeValue(field, raw)
}

export function buildGridPastePlan({
  records,
  fields,
  startRecordIndex,
  startFieldIndex,
  text,
  maxRecords = 100
}: {
  records: DataRecord[]
  fields: Field[]
  startRecordIndex: number
  startFieldIndex: number
  text: string
  maxRecords?: number
}): GridPastePlan {
  const rows = parseClipboardTable(text)
  const optimisticValues = new Map<string, Record<string, unknown>>()
  let cellsUsed = 0

  for (let rowIndex = 0; rowIndex < rows.length && rowIndex < maxRecords; rowIndex += 1) {
    const record = records[startRecordIndex + rowIndex]
    if (!record) break

    const values: Record<string, unknown> = {}
    for (let columnIndex = 0; columnIndex < rows[rowIndex].length; columnIndex += 1) {
      const field = fields[startFieldIndex + columnIndex]
      if (!field || field.type === "attachment" || field.type === "lookup" || field.type === "rollup" || field.type === "formula") continue
      values[field.id] = normalizePastedValue(field, rows[rowIndex][columnIndex])
      cellsUsed += 1
    }
    if (Object.keys(values).length > 0) optimisticValues.set(record.id, values)
  }

  return {
    records: records
      .filter((record) => optimisticValues.has(record.id))
      .map((record) => ({ id: record.id, version: record.version, values: optimisticValues.get(record.id) ?? {} })),
    optimisticValues,
    rowsUsed: optimisticValues.size,
    cellsUsed
  }
}
