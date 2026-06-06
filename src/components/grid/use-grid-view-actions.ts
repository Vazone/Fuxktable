"use client"

import {
  defaultDateField,
  defaultEndDateField,
  defaultKanbanGroupField,
  defaultStartDateField,
  fieldWidth
} from "@/components/grid/grid-field-utils"
import { apiFetch, formatError } from "@/lib/api"
import type { Field, View, ViewConfig } from "@/lib/types"

export type GridViewType = "grid" | "kanban" | "calendar" | "gantt" | "dashboard" | "form"

export function buildDefaultViewConfig(type: GridViewType, fields: Field[], config: ViewConfig): ViewConfig {
  const groupField = defaultKanbanGroupField(fields)
  const dateField = defaultDateField(fields)
  const startField = defaultStartDateField(fields)
  const endField = defaultEndDateField(fields)
  const metricField = fields.find((field) => field.type === "number" || field.type === "formula" || field.type === "rollup")
  const titleField = fields.find((field) => field.isPrimary) ?? fields[0]

  if (type === "kanban") {
    return {
      ...config,
      kanban: {
        groupFieldId: groupField?.id,
        titleFieldId: titleField?.id
      }
    }
  }
  if (type === "calendar") {
    return {
      ...config,
      calendar: {
        dateFieldId: dateField?.id,
        titleFieldId: titleField?.id
      }
    }
  }
  if (type === "gantt") {
    return {
      ...config,
      gantt: {
        startFieldId: startField?.id,
        endFieldId: endField?.id,
        titleFieldId: titleField?.id,
        groupFieldId: groupField?.id
      }
    }
  }
  if (type === "dashboard") {
    return {
      ...config,
      dashboard: {
        groupFieldId: groupField?.id,
        metricFieldId: metricField?.id,
        dateFieldId: endField?.id
      }
    }
  }
  if (type === "form") {
    return {
      ...config,
      form: {
        description: "提交后会写入当前数据表",
        submitLabel: "提交"
      }
    }
  }
  return config
}

export function gridViewNamePrefix(type: GridViewType) {
  if (type === "kanban") return "看板"
  if (type === "calendar") return "日历"
  if (type === "gantt") return "甘特"
  if (type === "dashboard") return "仪表盘"
  if (type === "form") return "表单"
  return "表格"
}

export function useGridViewActions({
  tableId,
  fields,
  views,
  config,
  currentView,
  setConfig,
  setError,
  load,
  onNavigate
}: {
  tableId: string
  fields: Field[]
  views: View[]
  config: ViewConfig
  currentView?: View
  setConfig: (nextConfig: ViewConfig) => void
  setError: (error: string) => void
  load: () => Promise<void>
  onNavigate: (href: string) => void
}) {
  async function saveConfig(nextConfig: ViewConfig) {
    if (!currentView) return
    setConfig(nextConfig)
    await apiFetch(`/api/views/${currentView.id}`, {
      method: "PATCH",
      body: JSON.stringify({ config: nextConfig })
    })
    await load()
  }

  async function createView(type: GridViewType = "grid") {
    try {
      const result = await apiFetch<{ view: { id: string } }>(`/api/tables/${tableId}/views`, {
        method: "POST",
        body: JSON.stringify({
          name: `${gridViewNamePrefix(type)} ${views.length + 1}`,
          type,
          config: buildDefaultViewConfig(type, fields, config)
        })
      })
      onNavigate(`/tables/${tableId}/views/${result.view.id}`)
    } catch (err) {
      setError(formatError(err))
    }
  }

  function updateFieldWidth(field: Field, width: number, persist = false) {
    const safeWidth = Math.min(800, Math.max(60, width || fieldWidth(field, config)))
    const nextConfig = {
      ...config,
      fieldWidths: { ...(config.fieldWidths ?? {}), [field.id]: safeWidth }
    } satisfies ViewConfig
    setConfig(nextConfig)
    if (persist) void saveConfig(nextConfig)
  }

  function toggleFieldHidden(field: Field, hidden: boolean) {
    const set = new Set(config.hiddenFieldIds ?? [])
    if (hidden) set.delete(field.id)
    else set.add(field.id)
    void saveConfig({ ...config, hiddenFieldIds: [...set] })
  }

  return {
    saveConfig,
    createView,
    updateFieldWidth,
    toggleFieldHidden
  }
}
