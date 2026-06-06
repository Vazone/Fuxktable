"use client"

import { useState, type FormEvent } from "react"
import { apiFetch, formatError } from "@/lib/api"
import type { Table } from "@/lib/types"

export function siblingTableCreateInput(baseId: string | null | undefined, tableName: string) {
  const name = tableName.trim()
  if (!baseId || !name) return null
  return {
    baseId,
    name,
    icon: name.slice(0, 1).toUpperCase()
  }
}

export function tableFirstViewHref(table: Table) {
  const view = table.views?.[0]
  return `/tables/${table.id}/views/${view?.id ?? "default"}`
}

export function useGridCreateTableActions({
  table,
  setError,
  onNavigate
}: {
  table: Table | null
  setError: (error: string) => void
  onNavigate: (href: string) => void
}) {
  const [showCreateTable, setShowCreateTable] = useState(false)
  const [newTableName, setNewTableName] = useState("")

  function openCreateTable() {
    setShowCreateTable(true)
  }

  function closeCreateTable() {
    setShowCreateTable(false)
  }

  async function createSiblingTable(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const input = siblingTableCreateInput(table?.baseId, newTableName)
    if (!input) return
    try {
      const result = await apiFetch<{ table: Table }>("/api/tables", {
        method: "POST",
        body: JSON.stringify(input)
      })
      setNewTableName("")
      setShowCreateTable(false)
      onNavigate(tableFirstViewHref(result.table))
    } catch (err) {
      setError(formatError(err))
    }
  }

  return {
    showCreateTable,
    setShowCreateTable,
    newTableName,
    setNewTableName,
    openCreateTable,
    closeCreateTable,
    createSiblingTable
  }
}
