"use client"

import Link from "next/link"
import { ArrowUpDown, Columns3, Download, Filter, LockKeyhole, PanelLeft, Plus, RefreshCw, Share2, Upload, Zap } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input, Select } from "@/components/ui/input"
import { inputValue } from "@/components/grid/grid-field-utils"
import { viewTypeLabel } from "@/components/grid/grid-view-utils"
import type { Field, Table, View, ViewConfig } from "@/lib/types"

type FilterCondition = NonNullable<NonNullable<ViewConfig["filters"]>["conditions"]>[number]

const operators = [
  { value: "equals", label: "等于" },
  { value: "notEquals", label: "不等于" },
  { value: "contains", label: "包含" },
  { value: "isEmpty", label: "为空" },
  { value: "isNotEmpty", label: "不为空" },
  { value: "greaterThan", label: "大于" },
  { value: "lessThan", label: "小于" },
  { value: "before", label: "早于" },
  { value: "after", label: "晚于" }
]

export function GridToolbar({
  table,
  baseTables,
  tableId,
  currentView,
  currentViewType,
  fields,
  config,
  visibleFieldCount,
  loadedRecords,
  totalRecords,
  busy,
  onRefresh,
  onAddRecord,
  onShowFields,
  onOpenAutomations,
  onOpenAccess,
  onOpenFormShare,
  onOpenImport,
  onExportCsv,
  onCreateTable,
  onDraftConfig,
  onSaveConfig
}: {
  table: Table | null
  baseTables: Table[]
  tableId: string
  currentView?: View
  currentViewType: string
  fields: Field[]
  config: ViewConfig
  visibleFieldCount: number
  loadedRecords: number
  totalRecords: number
  busy: boolean
  onRefresh: () => void
  onAddRecord: () => void
  onShowFields: () => void
  onOpenAutomations: () => void
  onOpenAccess: () => void
  onOpenFormShare: () => void
  onOpenImport: () => void
  onExportCsv: () => void
  onCreateTable: () => void
  onDraftConfig: (nextConfig: ViewConfig) => void
  onSaveConfig: (nextConfig: ViewConfig) => void
}) {
  const activeFilter = config.filters?.conditions?.[0]
  const activeSort = config.sorts?.[0]
  const activeFilterField = fields.find((field) => field.id === activeFilter?.fieldId)
  const filterNeedsValue = activeFilter ? !["isEmpty", "isNotEmpty"].includes(activeFilter.operator) : false

  function updateFilter(condition: FilterCondition, persist = false) {
    const nextConfig = {
      ...config,
      filters: { operator: config.filters?.operator ?? "and", conditions: [condition] }
    } satisfies ViewConfig
    onDraftConfig(nextConfig)
    if (persist) onSaveConfig(nextConfig)
  }

  return (
    <div className="border-b border-line bg-white">
      <div className="flex items-center justify-between gap-3 px-4 py-3">
        <div className="min-w-0">
          <div className="mb-1 flex items-center gap-2 text-xs text-ink/50">
            <PanelLeft size={14} />
            <span className="truncate">{table?.base?.workspace?.name ?? "工作区"}</span>
            <span>/</span>
            <span className="truncate">{table?.base?.name ?? "业务库"}</span>
          </div>
          <h1 className="truncate text-xl font-semibold text-ink">{table?.name ?? "数据表"}</h1>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button title="刷新" icon={<RefreshCw size={16} />} onClick={onRefresh} disabled={busy} />
          <Button title="新记录" variant="primary" icon={<Plus size={16} />} onClick={onAddRecord}>
            记录
          </Button>
          <Button title="字段" icon={<Columns3 size={16} />} onClick={onShowFields}>
            字段
          </Button>
          <Button title="自动化" icon={<Zap size={16} />} onClick={onOpenAutomations}>
            自动化
          </Button>
          <Button title="权限" icon={<LockKeyhole size={16} />} onClick={onOpenAccess}>
            权限
          </Button>
          {currentViewType === "form" ? (
            <Button title="分享表单" icon={<Share2 size={16} />} onClick={onOpenFormShare} disabled={busy}>
              分享
            </Button>
          ) : null}
          <Button title="导入" icon={<Upload size={16} />} onClick={onOpenImport} />
          <Button title="导出" icon={<Download size={16} />} onClick={onExportCsv} />
        </div>
      </div>

      <div className="flex gap-1 overflow-x-auto border-t border-line px-4 pt-2">
        {baseTables.map((baseTable) => {
          const firstView = baseTable.id === tableId ? currentView?.id : baseTable.views?.[0]?.id
          return (
            <Link
              key={baseTable.id}
              href={firstView ? `/tables/${baseTable.id}/views/${firstView}` : `/bases/${table?.baseId ?? ""}`}
              className={`flex h-9 shrink-0 items-center gap-2 rounded-t-md border border-b-0 px-3 text-sm ${
                baseTable.id === tableId ? "border-line bg-[#eee9e1] text-ink" : "border-transparent text-ink/60 hover:bg-paper"
              }`}
            >
              <span className="text-xs">{baseTable.icon ?? "表"}</span>
              <span>{baseTable.name}</span>
            </Link>
          )
        })}
        <button className="flex h-9 shrink-0 items-center gap-2 rounded-t-md border border-transparent px-3 text-sm text-ink/60 hover:bg-paper" onClick={onCreateTable}>
          <Plus size={14} />
          新表
        </button>
      </div>

      <div className="grid gap-2 border-t border-line px-4 py-3 xl:grid-cols-[1fr_1fr_auto]">
        <div className="flex min-w-0 gap-2">
          <Select
            value={activeFilter?.fieldId ?? ""}
            onChange={(event) =>
              onSaveConfig({
                ...config,
                filters: {
                  operator: "and",
                  conditions: event.target.value ? [{ fieldId: event.target.value, operator: activeFilter?.operator ?? "equals", value: activeFilter?.value ?? "" }] : []
                }
              })
            }
          >
            <option value="">筛选字段</option>
            {fields.map((field) => (
              <option key={field.id} value={field.id}>
                {field.name}
              </option>
            ))}
          </Select>
          <Select
            value={activeFilter?.operator ?? "equals"}
            onChange={(event) =>
              activeFilter &&
              updateFilter(
                {
                  ...activeFilter,
                  operator: event.target.value,
                  value: ["isEmpty", "isNotEmpty"].includes(event.target.value) ? undefined : activeFilter.value
                },
                true
              )
            }
          >
            {operators.map((operator) => (
              <option key={operator.value} value={operator.value}>
                {operator.label}
              </option>
            ))}
          </Select>
          {activeFilterField?.type === "checkbox" ? (
            <Select
              value={inputValue(activeFilter?.value)}
              disabled={!activeFilter || !filterNeedsValue}
              onChange={(event) => activeFilter && updateFilter({ ...activeFilter, value: event.target.value })}
              onBlur={() => onSaveConfig(config)}
            >
              <option value="">选择值</option>
              <option value="true">是</option>
              <option value="false">否</option>
            </Select>
          ) : activeFilterField?.type === "singleSelect" || activeFilterField?.type === "multiSelect" ? (
            <Select
              value={inputValue(activeFilter?.value)}
              disabled={!activeFilter || !filterNeedsValue}
              onChange={(event) => activeFilter && updateFilter({ ...activeFilter, value: event.target.value })}
              onBlur={() => onSaveConfig(config)}
            >
              <option value="">选择值</option>
              {(activeFilterField.config.options ?? []).map((option) => (
                <option key={option.id} value={option.id}>
                  {option.label}
                </option>
              ))}
            </Select>
          ) : (
            <Input
              placeholder="值"
              type={activeFilterField?.type === "number" ? "number" : activeFilterField?.type === "date" ? "date" : "text"}
              disabled={!activeFilter || !filterNeedsValue}
              value={inputValue(activeFilter?.value)}
              onChange={(event) => activeFilter && updateFilter({ ...activeFilter, value: event.target.value })}
              onBlur={() => onSaveConfig(config)}
            />
          )}
          <Button title="筛选" icon={<Filter size={16} />} onClick={() => onSaveConfig(config)} />
        </div>

        <div className="flex min-w-0 gap-2">
          <Select
            value={activeSort?.fieldId ?? ""}
            onChange={(event) =>
              onSaveConfig({
                ...config,
                sorts: event.target.value ? [{ fieldId: event.target.value, direction: activeSort?.direction ?? "asc" }] : []
              })
            }
          >
            <option value="">排序字段</option>
            {fields.map((field) => (
              <option key={field.id} value={field.id}>
                {field.name}
              </option>
            ))}
          </Select>
          <Select value={activeSort?.direction ?? "asc"} onChange={(event) => activeSort && onSaveConfig({ ...config, sorts: [{ ...activeSort, direction: event.target.value as "asc" | "desc" }] })}>
            <option value="asc">升序</option>
            <option value="desc">降序</option>
          </Select>
          <Button title="排序" icon={<ArrowUpDown size={16} />} onClick={() => onSaveConfig(config)} />
        </div>

        <div className="flex items-center gap-2 text-xs text-ink/55">
          <span className="rounded border border-line bg-paper px-2 py-1">{currentView?.name ?? "默认视图"}</span>
          <span className="rounded border border-line bg-paper px-2 py-1">{viewTypeLabel(currentViewType)}</span>
          <span className="rounded border border-line bg-paper px-2 py-1">{visibleFieldCount} 个可见字段</span>
          <span className="rounded border border-line bg-paper px-2 py-1">已加载 {loadedRecords}/{totalRecords}</span>
        </div>
      </div>
    </div>
  )
}
