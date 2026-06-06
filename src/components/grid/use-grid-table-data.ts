"use client"

import { useEffect, useState } from "react"
import { appendUniqueRecords } from "@/components/grid/grid-record-state"
import { apiFetch, formatError } from "@/lib/api"
import type { Activity, DataRecord, Table, User, ViewConfig } from "@/lib/types"

export const GRID_RECORD_PAGE_SIZE = 200

function isUnauthorizedError(error: unknown) {
  return error instanceof Error && "status" in error && (error as { status?: number }).status === 401
}

export function useGridTableData({ tableId, viewId, onUnauthorized }: { tableId: string; viewId: string; onUnauthorized: () => void }) {
  const [user, setUser] = useState<User | null>(null)
  const [table, setTable] = useState<Table | null>(null)
  const [records, setRecords] = useState<DataRecord[]>([])
  const [activities, setActivities] = useState<Activity[]>([])
  const [total, setTotal] = useState(0)
  const [recordPage, setRecordPage] = useState(1)
  const [config, setConfig] = useState<ViewConfig>({})
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(false)
  const [loadingMore, setLoadingMore] = useState(false)

  const views = table?.views ?? []
  const currentView = views.find((view) => view.id === viewId) ?? views[0]
  const canLoadMoreRecords = currentView?.type !== "form" && records.length < total

  async function fetchRecords(activeViewId: string, page: number) {
    return apiFetch<{ items: DataRecord[]; total: number }>(
      `/api/tables/${tableId}/records?viewId=${activeViewId}&page=${page}&pageSize=${GRID_RECORD_PAGE_SIZE}`
    )
  }

  async function load() {
    setBusy(true)
    setError("")
    try {
      const me = await apiFetch<{ user: User }>("/api/auth/me")
      setUser(me.user)
      const tableResult = await apiFetch<{ table: Table }>(`/api/tables/${tableId}`)
      const activeView = tableResult.table.views?.find((view) => view.id === viewId) ?? tableResult.table.views?.[0]
      if (!activeView) throw new Error("缺少视图")
      setTable(tableResult.table)
      setConfig(activeView.config ?? {})
      const [recordResult, activityResult] = await Promise.all([
        fetchRecords(activeView.id, 1),
        apiFetch<{ items: Activity[] }>(`/api/tables/${tableId}/activities?pageSize=20`)
      ])
      setRecords(recordResult.items)
      setTotal(recordResult.total)
      setRecordPage(1)
      setActivities(activityResult.items)
    } catch (err) {
      if (isUnauthorizedError(err)) onUnauthorized()
      setError(formatError(err))
    } finally {
      setBusy(false)
    }
  }

  async function loadMoreRecords() {
    if (!currentView || currentView.type === "form" || loadingMore || records.length >= total) return
    setLoadingMore(true)
    setError("")
    try {
      const nextPage = recordPage + 1
      const result = await fetchRecords(currentView.id, nextPage)
      setRecords((items) => appendUniqueRecords(items, result.items))
      setTotal(result.total)
      setRecordPage(nextPage)
    } catch (err) {
      setError(formatError(err))
    } finally {
      setLoadingMore(false)
    }
  }

  async function refreshActivities() {
    const result = await apiFetch<{ items: Activity[] }>(`/api/tables/${tableId}/activities?pageSize=20`)
    setActivities(result.items)
  }

  useEffect(() => {
    void load()
  }, [tableId, viewId])

  return {
    user,
    table,
    setTable,
    records,
    setRecords,
    activities,
    total,
    setTotal,
    config,
    setConfig,
    error,
    setError,
    busy,
    setBusy,
    loadingMore,
    currentView,
    canLoadMoreRecords,
    load,
    loadMoreRecords,
    refreshActivities
  }
}
