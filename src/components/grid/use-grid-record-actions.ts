"use client"

import type { Dispatch, SetStateAction } from "react"
import { buildGridPastePlan } from "@/components/grid/grid-paste-utils"
import {
  clearSelectedRecord,
  patchRecordsValues,
  patchRecordValues,
  removeRecord,
  replaceRecord,
  replaceRecords,
  replaceSelectedRecord,
  replaceSelectedRecordFromList
} from "@/components/grid/grid-record-state"
import { normalizeValue } from "@/components/grid/grid-field-utils"
import { apiFetch, formatError } from "@/lib/api"
import type { DataRecord, Field } from "@/lib/types"

type SetRecords = Dispatch<SetStateAction<DataRecord[]>>
type SetSelectedRecord = Dispatch<SetStateAction<DataRecord | null>>
type SetTotal = Dispatch<SetStateAction<number>>

export function useGridRecordActions({
  tableId,
  fields,
  columns,
  records,
  setRecords,
  setSelectedRecord,
  setTotal,
  setError,
  load,
  refreshActivities
}: {
  tableId: string
  fields: Field[]
  columns: Field[]
  records: DataRecord[]
  setRecords: SetRecords
  setSelectedRecord: SetSelectedRecord
  setTotal: SetTotal
  setError: (error: string) => void
  load: () => Promise<void>
  refreshActivities: () => Promise<void>
}) {
  async function createRecord(values: Record<string, unknown>) {
    try {
      await apiFetch(`/api/tables/${tableId}/records`, {
        method: "POST",
        body: JSON.stringify({ values })
      })
      await load()
    } catch (err) {
      setError(formatError(err))
    }
  }

  async function addRecord() {
    const primary = fields.find((field) => field.isPrimary) ?? fields[0]
    await createRecord(primary ? { [primary.id]: "新记录" } : {})
  }

  async function updateCell(record: DataRecord, field: Field, raw: string | boolean | string[]) {
    const value = normalizeValue(field, raw)
    const previous = records
    setRecords((items) => patchRecordValues(items, record.id, { [field.id]: value }))
    try {
      const result = await apiFetch<{ record: DataRecord }>(`/api/records/${record.id}`, {
        method: "PATCH",
        body: JSON.stringify({ version: record.version, values: { [field.id]: value } })
      })
      setRecords((items) => replaceRecord(items, result.record))
      setSelectedRecord((current) => replaceSelectedRecord(current, result.record))
      void refreshActivities()
    } catch (err) {
      setRecords(previous)
      setError(formatError(err))
    }
  }

  async function pasteGridCells(startRecordIndex: number, startFieldIndex: number, text: string) {
    const plan = buildGridPastePlan({ records, fields: columns, startRecordIndex, startFieldIndex, text })
    if (plan.records.length === 0) return
    const previous = records
    setError("")
    setRecords((items) => patchRecordsValues(items, plan.optimisticValues))
    try {
      const result = await apiFetch<{ records: DataRecord[]; count: number }>(`/api/tables/${tableId}/records/batch-update`, {
        method: "PATCH",
        body: JSON.stringify({ records: plan.records })
      })
      setRecords((items) => replaceRecords(items, result.records))
      setSelectedRecord((current) => replaceSelectedRecordFromList(current, result.records))
      void refreshActivities()
    } catch (err) {
      setRecords(previous)
      setError(formatError(err))
    }
  }

  async function deleteRow(record: DataRecord) {
    try {
      await apiFetch(`/api/records/${record.id}`, { method: "DELETE" })
      setRecords((items) => removeRecord(items, record.id))
      setSelectedRecord((current) => clearSelectedRecord(current, record.id))
      setTotal((value) => Math.max(0, value - 1))
      void refreshActivities()
    } catch (err) {
      setError(formatError(err))
    }
  }

  return {
    createRecord,
    addRecord,
    updateCell,
    pasteGridCells,
    deleteRow
  }
}
