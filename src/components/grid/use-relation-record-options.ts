import { useEffect, useMemo, useState } from "react"
import { apiFetch, formatError } from "@/lib/api"
import { recordOption } from "@/lib/record-title"
import type { DataRecord, Field, RecordOption } from "@/lib/types"

export type RelationOptionsState = {
  items: RecordOption[]
  total: number
  loading: boolean
  loaded: boolean
  error?: string
}

export type RelationLookups = Record<string, Record<string, RecordOption>>

type UseRelationRecordOptionsInput = {
  fields: Field[]
  records: DataRecord[]
  tableId: string
  onError: (message: string) => void
}

export function mergeRecordOptions(...groups: RecordOption[][]) {
  const map = new Map<string, RecordOption>()
  for (const group of groups) {
    for (const option of group) map.set(option.id, option)
  }
  return [...map.values()]
}

export function relationFieldsFor(fields: Field[]) {
  return fields.filter((field) => field.type === "linkRecord" && typeof field.config.linkedTableId === "string" && field.config.linkedTableId)
}

export function linkedTableIdsFor(fields: Field[]) {
  return [...new Set(relationFieldsFor(fields).map((field) => field.config.linkedTableId).filter((id): id is string => Boolean(id)))]
}

export function buildRelationOptionsByField({
  currentTableRecordOptions,
  relationFields,
  relationOptionsByTable,
  tableId
}: {
  currentTableRecordOptions: RecordOption[]
  relationFields: Field[]
  relationOptionsByTable: Record<string, RelationOptionsState>
  tableId: string
}) {
  const result: Record<string, RecordOption[]> = {}
  for (const field of relationFields) {
    const linkedTableId = field.config.linkedTableId
    if (!linkedTableId) continue
    result[field.id] = mergeRecordOptions(relationOptionsByTable[linkedTableId]?.items ?? [], linkedTableId === tableId ? currentTableRecordOptions : [])
  }
  return result
}

export function buildRelationLoadingByField({
  relationFields,
  relationOptionsByTable
}: {
  relationFields: Field[]
  relationOptionsByTable: Record<string, RelationOptionsState>
}) {
  const result: Record<string, boolean> = {}
  for (const field of relationFields) {
    const linkedTableId = field.config.linkedTableId
    result[field.id] = Boolean(linkedTableId && relationOptionsByTable[linkedTableId]?.loading)
  }
  return result
}

export function buildRelationLookups(relationFields: Field[], relationOptionsByField: Record<string, RecordOption[]>) {
  const result: RelationLookups = {}
  for (const field of relationFields) {
    result[field.id] = Object.fromEntries((relationOptionsByField[field.id] ?? []).map((option) => [option.id, option]))
  }
  return result
}

export function useRelationRecordOptions({ fields, records, tableId, onError }: UseRelationRecordOptionsInput) {
  const [relationOptionsByTable, setRelationOptionsByTable] = useState<Record<string, RelationOptionsState>>({})
  const relationFields = useMemo(() => relationFieldsFor(fields), [fields])
  const linkedTableIds = useMemo(() => linkedTableIdsFor(fields), [fields])
  const currentTableRecordOptions = useMemo(() => records.map((record) => recordOption(record, fields)), [records, fields])
  const relationOptionsByField = useMemo(
    () => buildRelationOptionsByField({ currentTableRecordOptions, relationFields, relationOptionsByTable, tableId }),
    [currentTableRecordOptions, relationFields, relationOptionsByTable, tableId]
  )
  const relationLoadingByField = useMemo(
    () => buildRelationLoadingByField({ relationFields, relationOptionsByTable }),
    [relationFields, relationOptionsByTable]
  )
  const relationLookups = useMemo(() => buildRelationLookups(relationFields, relationOptionsByField), [relationFields, relationOptionsByField])

  useEffect(() => {
    async function loadRelationOptions(linkedTableId: string) {
      setRelationOptionsByTable((state) => {
        const current = state[linkedTableId]
        if (current?.loading || current?.loaded) return state
        return { ...state, [linkedTableId]: { items: current?.items ?? [], total: current?.total ?? 0, loading: true, loaded: false } }
      })
      try {
        const result = await apiFetch<{ items: RecordOption[]; total: number }>(`/api/tables/${linkedTableId}/record-options?limit=200`)
        setRelationOptionsByTable((state) => ({
          ...state,
          [linkedTableId]: {
            items: result.items,
            total: result.total,
            loading: false,
            loaded: true
          }
        }))
      } catch (err) {
        const message = formatError(err)
        setRelationOptionsByTable((state) => ({
          ...state,
          [linkedTableId]: {
            items: state[linkedTableId]?.items ?? [],
            total: state[linkedTableId]?.total ?? 0,
            loading: false,
            loaded: true,
            error: message
          }
        }))
        onError(message)
      }
    }

    for (const linkedTableId of linkedTableIds) {
      const state = relationOptionsByTable[linkedTableId]
      if (!state?.loading && !state?.loaded) void loadRelationOptions(linkedTableId)
    }
  }, [linkedTableIds, onError, relationOptionsByTable])

  return {
    relationFields,
    relationLoadingByField,
    relationLookups,
    relationOptionsByField
  }
}
