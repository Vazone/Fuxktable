import type { DataRecord } from "@/lib/types"

export function appendUniqueRecords(current: DataRecord[], incoming: DataRecord[]) {
  const seen = new Set(current.map((record) => record.id))
  return [...current, ...incoming.filter((record) => !seen.has(record.id))]
}

export function replaceRecord(records: DataRecord[], updated: DataRecord) {
  return records.map((record) => (record.id === updated.id ? updated : record))
}

export function replaceRecords(records: DataRecord[], updatedRecords: DataRecord[]) {
  const updatedById = new Map(updatedRecords.map((record) => [record.id, record]))
  return records.map((record) => updatedById.get(record.id) ?? record)
}

export function patchRecordValues(records: DataRecord[], recordId: string, values: Record<string, unknown>) {
  return records.map((record) => (record.id === recordId ? { ...record, values: { ...record.values, ...values } } : record))
}

export function patchRecordsValues(records: DataRecord[], valuesByRecordId: Map<string, Record<string, unknown>>) {
  return records.map((record) => {
    const values = valuesByRecordId.get(record.id)
    return values ? { ...record, values: { ...record.values, ...values } } : record
  })
}

export function removeRecord(records: DataRecord[], recordId: string) {
  return records.filter((record) => record.id !== recordId)
}

export function replaceSelectedRecord(selected: DataRecord | null, updated: DataRecord) {
  return selected?.id === updated.id ? updated : selected
}

export function replaceSelectedRecordFromList(selected: DataRecord | null, updatedRecords: DataRecord[]) {
  if (!selected) return selected
  return updatedRecords.find((record) => record.id === selected.id) ?? selected
}

export function clearSelectedRecord(selected: DataRecord | null, deletedRecordId: string) {
  return selected?.id === deletedRecordId ? null : selected
}
