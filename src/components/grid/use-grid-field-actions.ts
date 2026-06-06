"use client"

import { useState, type FormEvent } from "react"
import { apiFetch, formatError } from "@/lib/api"
import type { Field, Table } from "@/lib/types"

export interface FieldDraft {
  name: string
  type: string
  options: string
  linkedTableId?: string
  relationFieldId?: string
  lookupFieldId?: string
  rollupFieldId?: string
  rollupFunction?: "count" | "countValues" | "sum" | "avg" | "min" | "max"
  formulaExpression?: string
}

export function defaultFieldDraft(): FieldDraft {
  return {
    name: "",
    type: "text",
    options: "待处理,进行中,已完成",
    linkedTableId: "",
    relationFieldId: "",
    lookupFieldId: "",
    rollupFieldId: "",
    rollupFunction: "count",
    formulaExpression: ""
  }
}

export function buildFieldCreateConfig(draft: FieldDraft, baseTables: Table[], tableId: string): Record<string, unknown> {
  if (draft.type === "singleSelect" || draft.type === "multiSelect") {
    return {
      options: draft.options
        .split(",")
        .map((label) => label.trim())
        .filter(Boolean)
        .map((label, index) => ({ id: `opt_${index + 1}`, label, color: ["gray", "sky", "moss", "gold"][index % 4] }))
    }
  }
  if (draft.type === "linkRecord") {
    return {
      linkedTableId: draft.linkedTableId || baseTables[0]?.id || tableId,
      relationMode: "many"
    }
  }
  if (draft.type === "lookup") {
    return {
      relationFieldId: draft.relationFieldId,
      lookupFieldId: draft.lookupFieldId
    }
  }
  if (draft.type === "rollup") {
    const rollupFunction = draft.rollupFunction ?? "count"
    return {
      relationFieldId: draft.relationFieldId,
      rollupFunction,
      ...(rollupFunction === "count" ? {} : { rollupFieldId: draft.rollupFieldId })
    }
  }
  if (draft.type === "formula") {
    return {
      formulaExpression: draft.formulaExpression
    }
  }
  return {}
}

export function useGridFieldActions({
  tableId,
  baseTables,
  load,
  setError
}: {
  tableId: string
  baseTables: Table[]
  load: () => Promise<void>
  setError: (error: string) => void
}) {
  const [newField, setNewField] = useState<FieldDraft>(defaultFieldDraft)

  async function createField(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    try {
      await apiFetch(`/api/tables/${tableId}/fields`, {
        method: "POST",
        body: JSON.stringify({ name: newField.name, type: newField.type, config: buildFieldCreateConfig(newField, baseTables, tableId) })
      })
      setNewField(defaultFieldDraft())
      await load()
    } catch (err) {
      setError(formatError(err))
    }
  }

  async function updateFieldSettings(field: Field, input: { name?: string; visibility?: "workspace" | "private"; isRequired?: boolean; sortOrder?: number }) {
    try {
      await apiFetch(`/api/fields/${field.id}`, {
        method: "PATCH",
        body: JSON.stringify(input)
      })
      await load()
    } catch (err) {
      setError(formatError(err))
      await load()
    }
  }

  async function deleteFieldSetting(field: Field) {
    if (field.isPrimary) return
    const confirmed = window.confirm(`删除字段“${field.name}”？该字段会从当前表格和所有视图中移除。`)
    if (!confirmed) return
    try {
      await apiFetch(`/api/fields/${field.id}`, { method: "DELETE" })
      await load()
    } catch (err) {
      setError(formatError(err))
    }
  }

  return {
    newField,
    setNewField,
    createField,
    updateFieldSettings,
    deleteFieldSetting
  }
}
