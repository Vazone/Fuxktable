"use client"

import { useState, type FormEvent } from "react"
import { buildGridImportPayload, downloadViewCsv } from "@/components/grid/grid-import-export"
import { apiFetch, formatError } from "@/lib/api"
import type { View } from "@/lib/types"

export function hasGridImportSource(csvText: string, importFile: File | null) {
  return Boolean(importFile || csvText.trim())
}

export function useGridImportExportActions({
  tableId,
  tableName,
  currentView,
  setBusy,
  setError,
  load
}: {
  tableId: string
  tableName?: string
  currentView?: View
  setBusy: (busy: boolean) => void
  setError: (error: string) => void
  load: () => Promise<void>
}) {
  const [showImport, setShowImport] = useState(false)
  const [csvText, setCsvText] = useState("")

  async function exportCsv() {
    if (!currentView) return
    try {
      await downloadViewCsv({ viewId: currentView.id, tableName, viewName: currentView.name })
    } catch (err) {
      setError(formatError(err))
    }
  }

  async function importCsv(event: FormEvent) {
    event.preventDefault()
    const form = event.currentTarget as HTMLFormElement
    const fileInput = form.elements.namedItem("importFile") as HTMLInputElement | null
    const textInput = form.elements.namedItem("csvText") as HTMLTextAreaElement | null
    const submittedFile = fileInput?.files?.[0] ?? null
    const submittedCsvText = textInput?.value ?? csvText

    if (!hasGridImportSource(submittedCsvText, submittedFile)) {
      setError("请选择 Excel/CSV 文件或粘贴 CSV 内容")
      return
    }
    setBusy(true)
    try {
      const payload = await buildGridImportPayload({ csvText: submittedCsvText, importFile: submittedFile })
      await apiFetch(`/api/tables/${tableId}/imports`, {
        method: "POST",
        body: JSON.stringify(payload)
      })
      setCsvText("")
      setShowImport(false)
      await load()
    } catch (err) {
      setError(formatError(err))
    } finally {
      setBusy(false)
    }
  }

  return {
    showImport,
    setShowImport,
    csvText,
    setCsvText,
    importCsv,
    exportCsv
  }
}
