"use client"

import Link from "next/link"
import { useRouter } from "next/navigation"
import { Activity, ArrowDown, ArrowLeft, ArrowRight, ArrowUp, BriefcaseBusiness, CalendarClock, CheckCircle2, ClipboardCheck, ClipboardList, Clock, Copy, Hash, LayoutDashboard, ListChecks, Pencil, Plus, Sigma, Table2, Target, Trash2, X } from "lucide-react"
import { useCallback, useEffect, useMemo, useState, type FormEvent, type ReactNode } from "react"
import { FieldValueDisplay } from "@/components/grid/field-value-display"
import { AppShell } from "@/components/shell/app-shell"
import { Button } from "@/components/ui/button"
import { Input, Select, Textarea } from "@/components/ui/input"
import { apiFetch, formatError } from "@/lib/api"
import { recordTitle } from "@/lib/record-title"
import { memberRoleLabel } from "@/lib/role-labels"
import type { AppMember, AppPage, AppPageBlock, BusinessApp, DataRecord, Field, User } from "@/lib/types"

interface TableLink {
  tableId: string
  name: string
  icon?: string | null
  recordCount?: number
  viewId?: string
  viewType?: string
  views?: Array<{
    id: string
    name: string
    type: string
    formShare?: { token: string; enabled: boolean; title?: string | null; submitLabel?: string | null } | null
  }>
}

interface QuickLink {
  label: string
  href: string
}

interface TableViewFormShare {
  token: string
  enabled: boolean
  title?: string | null
  submitLabel?: string | null
}

interface FormLink {
  tableId: string
  tableName: string
  tableIcon?: string | null
  viewId: string
  viewName: string
  title: string
  href: string
  visibility: "public" | "internal" | string
  submitLabel?: string | null
}

interface ApprovalInboxItem {
  id: string
  recordId: string
  tableId: string
  tableName: string
  tableIcon?: string | null
  viewId?: string | null
  title: string
  subtitle?: string
  stateLabel: string
  dueDate?: string | null
}

interface AppDashboardResult {
  totals: {
    tableCount: number
    recordCount: number
    completed: number
    completionRate: number | null
    metricTotal: number
    dueSoon: number
  }
  tables: DashboardTableSummary[]
}

interface DashboardTableSummary {
  tableId: string
  tableName: string
  tableIcon?: string | null
  viewId?: string | null
  viewType: string
  recordCount: number
  completed: number
  completionRate: number | null
  metricFieldName?: string | null
  metricTotal?: number | null
  dueFieldName?: string | null
  dueSoon: number
  groupFieldName?: string | null
  groups: Array<{ label: string; color: string; count: number }>
}

interface RecordListResult {
  items: DataRecord[]
  fields: Field[]
  view?: { id: string; name: string; type: string } | null
  total: number
}

type EditableBlockType = "text" | "dashboard" | "recordList" | "formLinks" | "workflowInbox" | "quickLinks" | "activity"
type PageTemplate = "overview" | "records" | "workflow" | "blank"
type BlockWidth = "full" | "half" | "third"
type BlockDraft = { type: EditableBlockType; title: string; body: string; tableId: string; viewId: string; limit: number; width: BlockWidth }

const editableBlockTypes: Array<{ value: EditableBlockType; label: string }> = [
  { value: "text", label: "文本" },
  { value: "dashboard", label: "业务概览" },
  { value: "recordList", label: "记录列表" },
  { value: "formLinks", label: "表单入口" },
  { value: "workflowInbox", label: "待审批" },
  { value: "quickLinks", label: "常用入口" },
  { value: "activity", label: "最近动态" }
]

const pageTemplates: Array<{ value: PageTemplate; label: string }> = [
  { value: "overview", label: "业务概览" },
  { value: "records", label: "记录工作台" },
  { value: "workflow", label: "审批待办" },
  { value: "blank", label: "空白页" }
]

const blockWidths: Array<{ value: BlockWidth; label: string }> = [
  { value: "full", label: "整行" },
  { value: "half", label: "半行" },
  { value: "third", label: "三分之一" }
]

function defaultBlockDraft(tables: TableLink[] = []): BlockDraft {
  const table = tables[0]
  const view = table?.views?.[0]
  return {
    type: "text",
    title: "说明",
    body: "",
    tableId: table?.tableId ?? "",
    viewId: view?.id ?? table?.viewId ?? "",
    limit: 5,
    width: "full"
  }
}

function asStringArray(value: unknown) {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : []
}

function asViewFormShares(value: unknown): TableViewFormShare[] {
  if (!Array.isArray(value)) return []
  return value
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === "object" && !Array.isArray(item)))
    .map((item) => ({
      token: String(item.token ?? ""),
      enabled: item.enabled === true,
      title: typeof item.title === "string" ? item.title : null,
      submitLabel: typeof item.submitLabel === "string" ? item.submitLabel : null
    }))
    .filter((item) => item.token)
}

function asTableLinks(value: unknown): TableLink[] {
  if (!Array.isArray(value)) return []
  return value
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === "object" && !Array.isArray(item)))
    .map((item) => ({
      tableId: String(item.tableId ?? ""),
      name: String(item.name ?? "未命名表"),
      icon: typeof item.icon === "string" ? item.icon : null,
      recordCount: typeof item.recordCount === "number" ? item.recordCount : undefined,
      viewId: typeof item.viewId === "string" ? item.viewId : undefined,
      viewType: typeof item.viewType === "string" ? item.viewType : undefined,
      views: Array.isArray(item.views)
        ? item.views
            .filter((view): view is Record<string, unknown> => Boolean(view && typeof view === "object" && !Array.isArray(view)))
            .map((view) => ({
              id: String(view.id ?? ""),
              name: String(view.name ?? view.type ?? "视图"),
              type: String(view.type ?? "grid")
            }))
            .filter((view) => view.id)
        : []
    }))
    .filter((item) => item.tableId)
}

function tableLinksFromApp(app: BusinessApp | null): TableLink[] {
  return (app?.base?.tables ?? []).map((table) => {
    const views = (table.views ?? []).map((view) => {
      const formShares = "formShares" in view ? asViewFormShares(view.formShares) : []
      return {
        id: view.id,
        name: view.name,
        type: view.type,
        formShare: formShares.find((share) => share.enabled) ?? null
      }
    })
    return {
      tableId: table.id,
      name: table.name,
      icon: table.icon,
      viewId: views[0]?.id,
      viewType: views[0]?.type,
      views
    }
  })
}

function tableForConfig(tables: TableLink[], tableId: unknown) {
  return tables.find((table) => table.tableId === tableId) ?? tables[0]
}

function viewForConfig(table: TableLink | undefined, viewId: unknown) {
  return table?.views?.find((view) => view.id === viewId) ?? table?.views?.[0]
}

function asQuickLinks(value: unknown): QuickLink[] {
  if (!Array.isArray(value)) return []
  return value
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === "object" && !Array.isArray(item)))
    .map((item) => ({
      label: String(item.label ?? "入口"),
      href: String(item.href ?? "#")
    }))
    .filter((item) => item.href !== "#")
}

function asFormLinks(value: unknown): FormLink[] {
  if (!Array.isArray(value)) return []
  return value
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === "object" && !Array.isArray(item)))
    .map((item) => ({
      tableId: String(item.tableId ?? ""),
      tableName: String(item.tableName ?? "业务表"),
      tableIcon: typeof item.tableIcon === "string" ? item.tableIcon : null,
      viewId: String(item.viewId ?? ""),
      viewName: String(item.viewName ?? "表单"),
      title: String(item.title ?? item.viewName ?? "表单入口"),
      href: String(item.href ?? "#"),
      visibility: String(item.visibility ?? "internal"),
      submitLabel: typeof item.submitLabel === "string" ? item.submitLabel : "填写"
    }))
    .filter((item) => item.tableId && item.viewId && item.href !== "#")
}

function formLinksFromTables(tables: TableLink[], config: Record<string, unknown>): FormLink[] {
  const configured = asFormLinks(config.forms)
  const dynamic = tables.flatMap((table) =>
    (table.views ?? [])
      .filter((view) => view.type === "form")
      .map((view) => {
        const share = view.formShare?.enabled ? view.formShare : null
        return {
          tableId: table.tableId,
          tableName: table.name,
          tableIcon: table.icon,
          viewId: view.id,
          viewName: view.name,
          title: share?.title ?? `${table.name}表单`,
          href: share?.token ? `/forms/${share.token}` : `/tables/${table.tableId}/views/${view.id}`,
          visibility: share?.token ? "public" : "internal",
          submitLabel: share?.submitLabel ?? "填写"
        }
      })
  )
  const links = dynamic.length > 0 ? dynamic : configured
  return links.slice(0, asLimit(config.limit, 6))
}

function asLimit(value: unknown, fallback = 8) {
  const number = typeof value === "number" ? value : Number(value)
  return Number.isFinite(number) ? Math.min(Math.max(Math.floor(number), 1), 50) : fallback
}

function asBlockWidth(value: unknown): BlockWidth {
  return blockWidths.find((item) => item.value === value)?.value ?? "full"
}

function blockWidthClass(width: BlockWidth) {
  if (width === "half") return "md:col-span-6"
  if (width === "third") return "md:col-span-4"
  return "md:col-span-12"
}

function mergeBlockConfig(block: AppPageBlock, patch: Record<string, unknown>) {
  return {
    ...block.config,
    ...patch,
    width: asBlockWidth(patch.width ?? block.config.width)
  }
}

function blockBody(block: AppPageBlock) {
  return typeof block.config.body === "string" ? block.config.body : ""
}

function blockTypeLabel(type: string) {
  return editableBlockTypes.find((item) => item.value === type)?.label ?? (type === "summary" ? "业务目标" : type === "tableList" ? "业务数据" : "区块")
}

function blockIcon(type: string) {
  if (type === "summary") return <Target size={17} />
  if (type === "tableList") return <Table2 size={17} />
  if (type === "quickLinks") return <ListChecks size={17} />
  if (type === "dashboard") return <LayoutDashboard size={17} />
  if (type === "recordList") return <Table2 size={17} />
  if (type === "formLinks") return <ClipboardList size={17} />
  if (type === "workflowInbox") return <ClipboardCheck size={17} />
  if (type === "activity") return <Activity size={17} />
  return <LayoutDashboard size={17} />
}

function formatCompactNumber(value: number | null | undefined) {
  if (value === null || value === undefined) return "-"
  return new Intl.NumberFormat("zh-CN", { maximumFractionDigits: 2, notation: Math.abs(value) >= 100000 ? "compact" : "standard" }).format(value)
}

function groupToneClass(color: string) {
  if (color === "moss") return "border-moss/25 bg-moss/10 text-moss"
  if (color === "sky") return "border-sky/25 bg-sky/10 text-sky"
  if (color === "berry") return "border-berry/25 bg-berry/10 text-berry"
  if (color === "gold") return "border-gold/25 bg-gold/10 text-gold"
  return "border-ink/10 bg-paper text-ink/60"
}

function MetricTile({ icon, label, value }: { icon: ReactNode; label: string; value: string | number }) {
  return (
    <div className="rounded-md border border-line bg-canvas px-3 py-3">
      <div className="flex items-center gap-2 text-xs text-ink/50">
        {icon}
        <span>{label}</span>
      </div>
      <div className="mt-2 text-xl font-semibold text-ink">{value}</div>
    </div>
  )
}

function DashboardBlock({ appId, block }: { appId: string; block: AppPageBlock }) {
  const limit = asLimit(block.config.limit, 6)
  const [dashboard, setDashboard] = useState<AppDashboardResult | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")

  useEffect(() => {
    let active = true
    setLoading(true)
    setError("")
    apiFetch<AppDashboardResult>(`/api/apps/${appId}/dashboard?limit=${limit}`)
      .then((result) => {
        if (active) setDashboard(result)
      })
      .catch((err) => {
        if (active) setError(formatError(err))
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [appId, limit])

  return (
    <section className="bg-white px-5 py-4">
      <div className="mb-3 flex items-center gap-2 text-moss">
        {blockIcon(block.type)}
        <h2 className="text-sm font-semibold text-ink">{block.title ?? "业务概览"}</h2>
      </div>
      {loading ? <p className="rounded-md border border-dashed border-line bg-canvas px-3 py-4 text-sm text-ink/45">加载中</p> : null}
      {!loading && error ? <p className="rounded-md border border-line bg-berry/10 px-3 py-3 text-sm text-berry">{error}</p> : null}
      {!loading && !error && dashboard ? (
        <div className="space-y-3">
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
            <MetricTile icon={<Table2 size={14} />} label="业务表" value={dashboard.totals.tableCount} />
            <MetricTile icon={<Hash size={14} />} label="记录" value={dashboard.totals.recordCount} />
            <MetricTile icon={<CheckCircle2 size={14} />} label="完成率" value={dashboard.totals.completionRate === null ? "-" : `${dashboard.totals.completionRate}%`} />
            <MetricTile icon={<Sigma size={14} />} label="数值汇总" value={formatCompactNumber(dashboard.totals.metricTotal)} />
            <MetricTile icon={<CalendarClock size={14} />} label="14天内到期" value={dashboard.totals.dueSoon} />
          </div>
          {dashboard.tables.length === 0 ? <p className="rounded-md border border-dashed border-line bg-canvas px-3 py-4 text-sm text-ink/45">暂无可统计的数据表</p> : null}
          {dashboard.tables.length > 0 ? (
            <div className="grid gap-2 xl:grid-cols-2">
              {dashboard.tables.map((table) => (
                <Link
                  key={table.tableId}
                  href={table.viewId ? `/tables/${table.tableId}/views/${table.viewId}` : "#"}
                  className="group rounded-md border border-line bg-canvas px-3 py-3 hover:border-moss"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="flex size-9 shrink-0 items-center justify-center rounded-md bg-moss text-sm font-semibold text-white">
                      {table.tableIcon || table.tableName.slice(0, 1)}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold text-ink">{table.tableName}</span>
                      <span className="mt-1 block truncate text-xs text-ink/55">
                        {table.recordCount} 条 · 完成 {table.completionRate === null ? "-" : `${table.completionRate}%`}
                        {table.metricFieldName ? ` · ${table.metricFieldName} ${formatCompactNumber(table.metricTotal)}` : ""}
                      </span>
                    </span>
                    <ArrowRight size={16} className="shrink-0 text-ink/35 group-hover:text-moss" />
                  </div>
                  {table.groups.length > 0 ? (
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {table.groups.map((group) => (
                        <span key={`${table.tableId}-${group.label}`} className={`rounded border px-1.5 py-0.5 text-[11px] font-medium ${groupToneClass(group.color)}`}>
                          {group.label} {group.count}
                        </span>
                      ))}
                    </div>
                  ) : null}
                </Link>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}
    </section>
  )
}

function RecordListBlock({ block }: { block: AppPageBlock }) {
  const tableId = typeof block.config.tableId === "string" ? block.config.tableId : ""
  const tableName = typeof block.config.tableName === "string" ? block.config.tableName : "业务表"
  const tableIcon = typeof block.config.tableIcon === "string" ? block.config.tableIcon : null
  const viewId = typeof block.config.viewId === "string" ? block.config.viewId : ""
  const viewName = typeof block.config.viewName === "string" ? block.config.viewName : "默认视图"
  const limit = asLimit(block.config.limit, 5)
  const [result, setResult] = useState<RecordListResult | null>(null)
  const [loading, setLoading] = useState(Boolean(tableId))
  const [error, setError] = useState("")

  useEffect(() => {
    if (!tableId) {
      setResult(null)
      setLoading(false)
      setError("")
      return
    }
    let active = true
    setLoading(true)
    setError("")
    const params = new URLSearchParams({ pageSize: String(limit) })
    if (viewId) params.set("viewId", viewId)
    apiFetch<RecordListResult>(`/api/tables/${tableId}/records?${params.toString()}`)
      .then((nextResult) => {
        if (active) setResult(nextResult)
      })
      .catch((err) => {
        if (active) setError(formatError(err))
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [limit, tableId, viewId])

  const fields = result?.fields ?? []
  const primaryField = fields.find((field) => field.isPrimary) ?? fields[0]
  const valueFields = fields.filter((field) => field.id !== primaryField?.id).slice(0, 3)
  const targetViewId = viewId || result?.view?.id

  return (
    <section className="bg-white px-5 py-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2 text-sky">
          {blockIcon(block.type)}
          <h2 className="truncate text-sm font-semibold text-ink">{block.title ?? "记录列表"}</h2>
        </div>
        {tableId ? (
          <Link
            href={targetViewId ? `/tables/${tableId}/views/${targetViewId}` : "#"}
            className="inline-flex min-w-0 items-center gap-2 rounded-md border border-line bg-canvas px-2.5 py-1.5 text-xs text-ink/60 hover:border-moss hover:text-moss"
          >
            <span className="flex size-6 shrink-0 items-center justify-center rounded bg-sky text-[11px] font-semibold text-white">{tableIcon || tableName.slice(0, 1)}</span>
            <span className="truncate">{tableName} · {viewName}</span>
            <ArrowRight size={13} />
          </Link>
        ) : null}
      </div>
      {!tableId ? <p className="rounded-md border border-dashed border-line bg-canvas px-3 py-4 text-sm text-ink/45">暂无可用业务表</p> : null}
      {loading ? <p className="rounded-md border border-dashed border-line bg-canvas px-3 py-4 text-sm text-ink/45">加载中</p> : null}
      {!loading && error ? <p className="rounded-md border border-line bg-berry/10 px-3 py-3 text-sm text-berry">{error}</p> : null}
      {!loading && !error && result && result.items.length === 0 ? (
        <p className="rounded-md border border-dashed border-line bg-canvas px-3 py-4 text-sm text-ink/45">暂无记录</p>
      ) : null}
      {!loading && !error && result && result.items.length > 0 ? (
        <div className="divide-y divide-line overflow-hidden rounded-md border border-line bg-canvas">
          {result.items.map((record) => (
            <Link
              key={record.id}
              href={targetViewId ? `/tables/${tableId}/views/${targetViewId}?recordId=${record.id}` : "#"}
              className="group grid gap-2 px-3 py-3 hover:bg-white md:grid-cols-[minmax(0,1.2fr)_minmax(0,1.8fr)_auto] md:items-center"
            >
              <div className="min-w-0">
                <div className="truncate text-sm font-semibold text-ink">{recordTitle(record, fields)}</div>
                <div className="mt-1 text-xs text-ink/45">v{record.version}</div>
              </div>
              <div className="flex min-w-0 flex-wrap gap-1.5">
                {valueFields.map((field) => (
                  <span key={field.id} className="inline-flex min-w-0 max-w-full items-center gap-1.5">
                    <span className="max-w-20 truncate text-[11px] text-ink/40">{field.name}</span>
                    <FieldValueDisplay field={field} value={record.values[field.id]} compact className="max-w-40" />
                  </span>
                ))}
              </div>
              <ArrowRight size={15} className="hidden justify-self-end text-ink/35 group-hover:text-moss md:block" />
            </Link>
          ))}
        </div>
      ) : null}
    </section>
  )
}

function RecordListConfigEditor({
  block,
  tables,
  saving,
  onUpdate
}: {
  block: AppPageBlock
  tables: TableLink[]
  saving: boolean
  onUpdate: (config: Record<string, unknown>) => void
}) {
  const table = tableForConfig(tables, block.config.tableId)
  const view = viewForConfig(table, block.config.viewId)
  const limit = asLimit(block.config.limit, 5)

  if (tables.length === 0) {
    return <div className="md:col-span-3 rounded-md border border-dashed border-line bg-white px-3 py-2 text-sm text-ink/45">暂无可嵌入的业务表</div>
  }

  return (
    <div className="md:col-span-3 grid gap-2 rounded-md border border-line bg-white p-2 md:grid-cols-[1fr_1fr_110px]">
      <label className="block">
        <span className="mb-1 block text-xs font-medium text-ink/50">数据表</span>
        <Select
          value={table?.tableId ?? ""}
          disabled={saving}
          onChange={(event) => {
            const nextTable = tables.find((item) => item.tableId === event.target.value) ?? tables[0]
            const nextView = nextTable?.views?.[0]
            onUpdate({ ...block.config, tableId: nextTable?.tableId, viewId: nextView?.id, limit })
          }}
        >
          {tables.map((item) => (
            <option key={item.tableId} value={item.tableId}>
              {item.name}
            </option>
          ))}
        </Select>
      </label>
      <label className="block">
        <span className="mb-1 block text-xs font-medium text-ink/50">视图</span>
        <Select
          value={view?.id ?? ""}
          disabled={saving || !table}
          onChange={(event) => onUpdate({ ...block.config, tableId: table?.tableId, viewId: event.target.value, limit })}
        >
          {(table?.views ?? []).map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </Select>
      </label>
      <label className="block">
        <span className="mb-1 block text-xs font-medium text-ink/50">数量</span>
        <Input
          type="number"
          min={1}
          max={20}
          defaultValue={limit}
          disabled={saving}
          onBlur={(event) => onUpdate({ ...block.config, tableId: table?.tableId, viewId: view?.id, limit: asLimit(event.currentTarget.value, limit) })}
        />
      </label>
    </div>
  )
}

function WorkflowInboxBlock({ appId, block }: { appId: string; block: AppPageBlock }) {
  const limit = asLimit(block.config.limit)
  const [items, setItems] = useState<ApprovalInboxItem[]>([])
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")

  useEffect(() => {
    let active = true
    setLoading(true)
    setError("")
    apiFetch<{ items: ApprovalInboxItem[]; total: number }>(`/api/apps/${appId}/workflow-inbox?limit=${limit}`)
      .then((result) => {
        if (!active) return
        setItems(result.items)
        setTotal(result.total)
      })
      .catch((err) => {
        if (active) setError(formatError(err))
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [appId, limit])

  return (
    <section className="bg-white px-5 py-4">
      <div className="mb-3 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-berry">
          {blockIcon(block.type)}
          <h2 className="text-sm font-semibold text-ink">{block.title ?? "待审批"}</h2>
        </div>
        {total > 0 ? <span className="rounded-full bg-berry/10 px-2 py-1 text-xs font-medium text-berry">{total}</span> : null}
      </div>
      {loading ? <p className="rounded-md border border-dashed border-line bg-canvas px-3 py-4 text-sm text-ink/45">加载中</p> : null}
      {!loading && error ? <p className="rounded-md border border-line bg-berry/10 px-3 py-3 text-sm text-berry">{error}</p> : null}
      {!loading && !error && items.length === 0 ? (
        <p className="rounded-md border border-dashed border-line bg-canvas px-3 py-4 text-sm text-ink/45">暂无待审批记录</p>
      ) : null}
      {!loading && !error && items.length > 0 ? (
        <div className="grid gap-2">
          {items.map((item) => (
            <Link
              key={item.id}
              href={item.viewId ? `/tables/${item.tableId}/views/${item.viewId}?recordId=${item.recordId}` : "#"}
              className="group flex min-w-0 items-center gap-3 rounded-md border border-line bg-canvas px-3 py-3 hover:border-moss"
            >
              <span className="flex size-9 shrink-0 items-center justify-center rounded-md bg-berry text-sm font-semibold text-white">
                {item.tableIcon || item.tableName.slice(0, 1)}
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex min-w-0 flex-wrap items-center gap-2">
                  <span className="truncate text-sm font-semibold text-ink">{item.title}</span>
                  <span className="rounded border border-sky/25 bg-sky/10 px-1.5 py-0.5 text-[11px] font-medium text-sky">{item.stateLabel}</span>
                </span>
                <span className="mt-1 flex min-w-0 flex-wrap items-center gap-2 text-xs text-ink/55">
                  <span className="truncate">{item.tableName}</span>
                  {item.dueDate ? (
                    <span className="inline-flex items-center gap-1">
                      <Clock size={12} />
                      {item.dueDate}
                    </span>
                  ) : null}
                  {item.subtitle ? <span className="truncate">{item.subtitle}</span> : null}
                </span>
              </span>
              <ArrowRight size={16} className="shrink-0 text-ink/35 group-hover:text-moss" />
            </Link>
          ))}
        </div>
      ) : null}
    </section>
  )
}

function BlockView({ appId, block, tables }: { appId: string; block: AppPageBlock; tables: TableLink[] }) {
  if (block.type === "summary") {
    const outcomes = asStringArray(block.config.outcomes)
    const description = typeof block.config.description === "string" ? block.config.description : ""
    const tableCount = typeof block.config.tableCount === "number" ? block.config.tableCount : outcomes.length
    return (
      <section className="bg-white px-5 py-4">
        <div className="mb-3 flex items-center gap-2 text-moss">
          {blockIcon(block.type)}
          <h2 className="text-sm font-semibold text-ink">{block.title ?? "业务目标"}</h2>
        </div>
        {description ? <p className="max-w-3xl text-sm leading-6 text-ink/65">{description}</p> : null}
        <div className="mt-4 grid gap-2 sm:grid-cols-3">
          {outcomes.map((outcome) => (
            <div key={outcome} className="rounded-md border border-line bg-canvas px-3 py-2 text-sm text-ink/75">
              {outcome}
            </div>
          ))}
          <div className="rounded-md border border-line bg-canvas px-3 py-2 text-sm text-ink/75">{tableCount} 张业务表</div>
        </div>
      </section>
    )
  }

  if (block.type === "tableList") {
    const tables = asTableLinks(block.config.tables)
    return (
      <section className="bg-white px-5 py-4">
        <div className="mb-3 flex items-center gap-2 text-sky">
          {blockIcon(block.type)}
          <h2 className="text-sm font-semibold text-ink">{block.title ?? "业务数据"}</h2>
        </div>
        <div className="grid gap-3 md:grid-cols-2">
          {tables.map((table) => (
            <Link
              key={table.tableId}
              href={table.viewId ? `/tables/${table.tableId}/views/${table.viewId}` : "#"}
              className="group flex items-center gap-3 rounded-md border border-line bg-canvas px-3 py-3 hover:border-moss"
            >
              <span className="flex size-9 shrink-0 items-center justify-center rounded-md bg-sky text-sm font-semibold text-white">
                {table.icon || table.name.slice(0, 1)}
              </span>
              <span className="min-w-0">
                <span className="block truncate text-sm font-semibold text-ink">{table.name}</span>
                <span className="text-xs text-ink/55">{table.recordCount ?? 0} 条初始记录 · {table.viewType ?? "grid"}</span>
              </span>
              <ArrowRight size={16} className="ml-auto text-ink/35 group-hover:text-moss" />
            </Link>
          ))}
        </div>
      </section>
    )
  }

  if (block.type === "quickLinks") {
    const links = asQuickLinks(block.config.links)
    return (
      <section className="bg-white px-5 py-4">
        <div className="mb-3 flex items-center gap-2 text-gold">
          {blockIcon(block.type)}
          <h2 className="text-sm font-semibold text-ink">{block.title ?? "常用入口"}</h2>
        </div>
        <div className="flex flex-wrap gap-2">
          {links.map((link) => (
            <Link key={link.href} href={link.href} className="rounded-md border border-line bg-canvas px-3 py-2 text-sm text-ink/75 hover:border-moss hover:text-moss">
              {link.label}
            </Link>
          ))}
          {links.length === 0 ? <span className="rounded-md border border-dashed border-line bg-canvas px-3 py-2 text-sm text-ink/45">暂无常用入口</span> : null}
        </div>
      </section>
    )
  }

  if (block.type === "formLinks") {
    const forms = formLinksFromTables(tables, block.config)
    return (
      <section className="bg-white px-5 py-4">
        <div className="mb-3 flex items-center gap-2 text-moss">
          {blockIcon(block.type)}
          <h2 className="text-sm font-semibold text-ink">{block.title ?? "表单入口"}</h2>
        </div>
        <div className="grid gap-2 md:grid-cols-2">
          {forms.map((form) => (
            <Link
              key={`${form.tableId}-${form.viewId}-${form.href}`}
              href={form.href}
              className="group flex min-w-0 items-center gap-3 rounded-md border border-line bg-canvas px-3 py-3 hover:border-moss"
            >
              <span className="flex size-9 shrink-0 items-center justify-center rounded-md bg-moss text-sm font-semibold text-white">
                {form.tableIcon || form.tableName.slice(0, 1)}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold text-ink">{form.title}</span>
                <span className="mt-1 flex min-w-0 flex-wrap items-center gap-1.5 text-xs text-ink/55">
                  <span className="truncate">{form.tableName} · {form.viewName}</span>
                  <span className="rounded border border-line bg-white px-1.5 py-0.5 text-[11px] text-ink/50">{form.visibility === "public" ? "公开" : "内部"}</span>
                </span>
              </span>
              <span className="hidden shrink-0 rounded-md border border-line bg-white px-2 py-1 text-xs text-ink/60 group-hover:border-moss group-hover:text-moss sm:inline-flex">
                {form.submitLabel || "填写"}
              </span>
              <ArrowRight size={15} className="shrink-0 text-ink/35 group-hover:text-moss" />
            </Link>
          ))}
          {forms.length === 0 ? <span className="rounded-md border border-dashed border-line bg-canvas px-3 py-3 text-sm text-ink/45">暂无可用表单</span> : null}
        </div>
      </section>
    )
  }

  if (block.type === "text") {
    const body = blockBody(block)
    return (
      <section className="bg-white px-5 py-4">
        <div className="mb-3 flex items-center gap-2 text-ink/70">
          {blockIcon(block.type)}
          <h2 className="text-sm font-semibold text-ink">{block.title ?? "文本"}</h2>
        </div>
        <p className="whitespace-pre-wrap text-sm leading-6 text-ink/65">{body || "暂无内容"}</p>
      </section>
    )
  }

  if (block.type === "workflowInbox") {
    return <WorkflowInboxBlock appId={appId} block={block} />
  }

  if (block.type === "dashboard") {
    return <DashboardBlock appId={appId} block={block} />
  }

  if (block.type === "recordList") {
    return <RecordListBlock block={block} />
  }

  return (
    <section className="bg-white px-5 py-4">
      <div className="mb-2 flex items-center gap-2 text-berry">
        {blockIcon(block.type)}
        <h2 className="text-sm font-semibold text-ink">{block.title ?? "区块"}</h2>
      </div>
      <p className="text-sm text-ink/60">该区块已预留，后续会接入真实业务数据。</p>
    </section>
  )
}

export function AppClient({ appId }: { appId: string }) {
  const router = useRouter()
  const [user, setUser] = useState<User | null>(null)
  const [app, setApp] = useState<BusinessApp | null>(null)
  const [error, setError] = useState("")
  const [editing, setEditing] = useState(false)
  const [saving, setSaving] = useState(false)
  const [draft, setDraft] = useState<BlockDraft>(() => defaultBlockDraft())
  const [accessDraft, setAccessDraft] = useState("workspace")
  const [memberDraft, setMemberDraft] = useState({ email: "", role: "viewer" })
  const [activePageId, setActivePageId] = useState("")
  const [pageDraft, setPageDraft] = useState({ name: "", icon: "" })
  const [newPageName, setNewPageName] = useState("")
  const [newPageTemplate, setNewPageTemplate] = useState<PageTemplate>("overview")

  const loadApp = useCallback(async () => {
    try {
      const [me, result] = await Promise.all([
        apiFetch<{ user: User }>("/api/auth/me"),
        apiFetch<{ app: BusinessApp }>(`/api/apps/${appId}`)
      ])
      setUser(me.user)
      setApp(result.app)
      setError("")
    } catch (err) {
      if (err instanceof Error && "status" in err && (err as { status?: number }).status === 401) router.replace("/auth/login")
      setError(formatError(err))
    }
  }, [appId, router])

  useEffect(() => {
    void loadApp()
  }, [loadApp])

  useEffect(() => {
    if (app?.visibility) setAccessDraft(app.visibility)
  }, [app?.visibility])

  const pages = useMemo(() => app?.pages ?? [], [app])
  const page = pages.find((item) => item.id === activePageId) ?? pages[0]
  const blocks = useMemo(() => page?.blocks ?? [], [page])
  const appTables = useMemo(() => tableLinksFromApp(app), [app])

  useEffect(() => {
    const queryPageId = typeof window !== "undefined" ? new URLSearchParams(window.location.search).get("pageId") : null
    const nextPage = pages.find((item) => item.id === activePageId) ?? pages.find((item) => item.id === queryPageId) ?? pages[0]
    if (nextPage && nextPage.id !== activePageId) setActivePageId(nextPage.id)
  }, [activePageId, pages])

  useEffect(() => {
    setPageDraft({ name: page?.name ?? "", icon: page?.icon ?? "" })
  }, [page?.id, page?.icon, page?.name])

  useEffect(() => {
    if (appTables.length > 0 && !draft.tableId) {
      const nextDraft = defaultBlockDraft(appTables)
      setDraft((current) => ({ ...current, tableId: nextDraft.tableId, viewId: nextDraft.viewId }))
    }
  }, [appTables, draft.tableId])

  function draftConfig() {
    if (draft.type === "text") return { body: draft.body, width: draft.width }
    if (draft.type === "dashboard") return { limit: 6, width: draft.width }
    if (draft.type === "recordList") {
      const table = tableForConfig(appTables, draft.tableId)
      const view = viewForConfig(table, draft.viewId)
      return { tableId: table?.tableId, viewId: view?.id, limit: draft.limit, width: draft.width }
    }
    if (draft.type === "formLinks") return { limit: 6, width: draft.width }
    if (draft.type === "workflowInbox") return { limit: 8, width: draft.width }
    return { width: draft.width }
  }

  async function mutate(action: () => Promise<void>) {
    setSaving(true)
    setError("")
    try {
      await action()
      await loadApp()
    } catch (err) {
      setError(formatError(err))
    } finally {
      setSaving(false)
    }
  }

  function setPageUrl(pageId: string) {
    if (typeof window === "undefined") return
    const url = new URL(window.location.href)
    url.searchParams.set("pageId", pageId)
    window.history.replaceState(null, "", url)
  }

  function selectPage(nextPage: AppPage) {
    setActivePageId(nextPage.id)
    setPageUrl(nextPage.id)
  }

  async function createPage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!app || !newPageName.trim()) return
    await mutate(async () => {
      const result = await apiFetch<{ page: AppPage }>(`/api/apps/${app.id}/pages`, {
        method: "POST",
        body: JSON.stringify({ name: newPageName.trim(), icon: newPageName.trim().slice(0, 1) || "页", template: newPageTemplate })
      })
      setNewPageName("")
      setNewPageTemplate("overview")
      selectPage(result.page)
    })
  }

  async function updatePage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!page || !pageDraft.name.trim()) return
    await mutate(async () => {
      await apiFetch(`/api/app-pages/${page.id}`, {
        method: "PATCH",
        body: JSON.stringify({ name: pageDraft.name.trim(), icon: pageDraft.icon.trim() || null })
      })
    })
  }

  async function movePage(targetPage: AppPage, direction: -1 | 1) {
    const index = pages.findIndex((item) => item.id === targetPage.id)
    const adjacent = pages[index + direction]
    if (!adjacent) return
    const nextSortOrder = direction < 0 ? adjacent.sortOrder - 1 : adjacent.sortOrder + 1
    await mutate(async () => {
      await apiFetch(`/api/app-pages/${targetPage.id}`, {
        method: "PATCH",
        body: JSON.stringify({ sortOrder: nextSortOrder })
      })
    })
  }

  async function deletePage(targetPage: AppPage) {
    if (pages.length <= 1) return
    if (!window.confirm(`删除页面“${targetPage.name}”？`)) return
    const fallback = pages.find((item) => item.id !== targetPage.id)
    await mutate(async () => {
      await apiFetch(`/api/app-pages/${targetPage.id}`, { method: "DELETE" })
      if (fallback) selectPage(fallback)
    })
  }

  async function duplicatePage(targetPage: AppPage) {
    await mutate(async () => {
      const result = await apiFetch<{ page: AppPage }>(`/api/app-pages/${targetPage.id}/duplicate`, {
        method: "POST",
        body: JSON.stringify({ name: `${targetPage.name} 副本`, icon: (targetPage.icon ?? targetPage.name.slice(0, 1)) || "页" })
      })
      selectPage(result.page)
    })
  }

  async function createBlock(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!page) return
    await mutate(async () => {
      await apiFetch(`/api/app-pages/${page.id}/blocks`, {
        method: "POST",
        body: JSON.stringify({
          type: draft.type,
          title: draft.title,
          config: draftConfig()
        })
      })
      setDraft(defaultBlockDraft(appTables))
    })
  }

  async function updateBlock(block: AppPageBlock, input: { title?: string | null; config?: Record<string, unknown>; sortOrder?: number }) {
    await mutate(async () => {
      await apiFetch(`/api/app-blocks/${block.id}`, {
        method: "PATCH",
        body: JSON.stringify(input)
      })
    })
  }

  async function deleteBlock(block: AppPageBlock) {
    await mutate(async () => {
      await apiFetch(`/api/app-blocks/${block.id}`, { method: "DELETE" })
    })
  }

  async function moveBlock(block: AppPageBlock, direction: -1 | 1) {
    const index = blocks.findIndex((item) => item.id === block.id)
    const adjacent = blocks[index + direction]
    if (!adjacent) return
    const nextSortOrder = direction < 0 ? adjacent.sortOrder - 1 : adjacent.sortOrder + 1
    await updateBlock(block, { sortOrder: nextSortOrder })
  }

  async function updateAccess(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    await mutate(async () => {
      await apiFetch(`/api/apps/${appId}/access`, {
        method: "PATCH",
        body: JSON.stringify({ visibility: accessDraft })
      })
    })
  }

  async function upsertMember(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!memberDraft.email.trim()) return
    await mutate(async () => {
      await apiFetch(`/api/apps/${appId}/members`, {
        method: "POST",
        body: JSON.stringify(memberDraft)
      })
      setMemberDraft({ email: "", role: "viewer" })
    })
  }

  async function removeMember(member: AppMember) {
    const label = member.user?.name ?? member.user?.email ?? member.userId
    if (!window.confirm(`移除应用成员“${label}”？`)) return
    await mutate(async () => {
      await apiFetch(`/api/apps/${appId}/members`, {
        method: "DELETE",
        body: JSON.stringify({ userId: member.userId })
      })
    })
  }

  const draftTable = tableForConfig(appTables, draft.tableId)
  const draftView = viewForConfig(draftTable, draft.viewId)
  const canCopyPages = app?.currentUserActions?.includes("copy") ?? false

  return (
    <AppShell user={user}>
      <section className="mx-auto max-w-6xl px-4 py-6">
        <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
          <div>
            <Link href={app ? `/workspaces/${app.workspaceId}` : "/workspaces"} className="text-sm text-moss hover:underline">
              工作区
            </Link>
            <div className="mt-2 flex items-center gap-3">
              <span className="flex size-11 items-center justify-center rounded-md bg-moss text-base font-semibold text-white">
                {app?.icon || app?.name.slice(0, 1) || "应"}
              </span>
              <div>
                <h1 className="text-2xl font-semibold text-ink">{app?.name ?? "业务应用"}</h1>
                <p className="mt-1 text-sm text-ink/55">{app?.description ?? "应用首页"}</p>
              </div>
            </div>
          </div>
          {app?.base ? (
            <Link href={`/bases/${app.base.id}`} className="rounded-md border border-line bg-white px-3 py-2 text-sm text-ink/70 hover:border-moss hover:text-moss">
              业务库：{app.base.name}
            </Link>
          ) : null}
        </div>

        {error ? <p className="mb-4 rounded-md bg-berry/10 px-3 py-2 text-sm text-berry">{error}</p> : null}

        <div className="overflow-hidden rounded-lg border border-line bg-white shadow-soft">
          <div className="border-b border-line bg-canvas px-5 py-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex min-w-0 items-center gap-2">
                <BriefcaseBusiness size={17} className="text-moss" />
                <div className="flex min-w-0 flex-wrap items-center gap-1">
                  {pages.length === 0 ? <h2 className="font-semibold text-ink">业务首页</h2> : null}
                  {pages.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      className={`inline-flex max-w-[180px] items-center gap-1 rounded-md border px-3 py-1.5 text-sm font-medium transition ${
                        item.id === page?.id ? "border-ink bg-ink text-white" : "border-line bg-white text-ink/70 hover:border-moss hover:text-moss"
                      }`}
                      onClick={() => selectPage(item)}
                    >
                      <span className="shrink-0">{item.icon || item.name.slice(0, 1) || "页"}</span>
                      <span className="truncate">{item.name}</span>
                    </button>
                  ))}
                </div>
              </div>
              <Button
                variant={editing ? "secondary" : "ghost"}
                icon={editing ? <X size={15} /> : <Pencil size={15} />}
                onClick={() => setEditing((value) => !value)}
              >
                {editing ? "完成" : "编辑应用"}
              </Button>
            </div>
          </div>
          {editing && page ? (
            <div className="border-b border-line bg-paper px-5 py-3">
              <div className="mb-3 grid gap-3 lg:grid-cols-[1.3fr_1fr]">
                <form onSubmit={updatePage} className="grid gap-2 rounded-md border border-line bg-white p-3 md:grid-cols-[80px_1fr_auto_auto]">
                  <label className="block">
                    <span className="mb-1 block text-xs font-medium text-ink/55">图标</span>
                    <Input maxLength={8} value={pageDraft.icon} onChange={(event) => setPageDraft((current) => ({ ...current, icon: event.target.value }))} />
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-xs font-medium text-ink/55">当前页面</span>
                    <Input value={pageDraft.name} onChange={(event) => setPageDraft((current) => ({ ...current, name: event.target.value }))} />
                  </label>
                  <Button
                    type="submit"
                    variant="secondary"
                    className="self-end"
                    disabled={saving || !pageDraft.name.trim() || (pageDraft.name.trim() === page.name && (pageDraft.icon.trim() || "") === (page.icon ?? ""))}
                  >
                    保存页面
                  </Button>
                  <div className="flex items-end justify-end gap-1">
                    <Button type="button" title="前移页面" variant="ghost" className="w-9 px-0" icon={<ArrowLeft size={15} />} disabled={saving || pages.indexOf(page) === 0} onClick={() => void movePage(page, -1)} />
                    <Button type="button" title="后移页面" variant="ghost" className="w-9 px-0" icon={<ArrowRight size={15} />} disabled={saving || pages.indexOf(page) === pages.length - 1} onClick={() => void movePage(page, 1)} />
                    <Button type="button" title={canCopyPages ? "复制页面" : "页面复制已关闭"} variant="ghost" className="w-9 px-0" icon={<Copy size={15} />} disabled={saving || !canCopyPages} onClick={() => void duplicatePage(page)} />
                    <Button type="button" title="删除页面" variant="ghost" className="w-9 px-0 text-berry" icon={<Trash2 size={15} />} disabled={saving || pages.length <= 1} onClick={() => void deletePage(page)} />
                  </div>
                </form>
                <form onSubmit={createPage} className="grid gap-2 rounded-md border border-line bg-white p-3 md:grid-cols-[1fr_150px_auto]">
                  <label className="block">
                    <span className="mb-1 block text-xs font-medium text-ink/55">新增页面</span>
                    <Input placeholder="页面名称" value={newPageName} onChange={(event) => setNewPageName(event.target.value)} />
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-xs font-medium text-ink/55">页面模板</span>
                    <Select value={newPageTemplate} onChange={(event) => setNewPageTemplate(event.target.value as PageTemplate)}>
                      {pageTemplates.map((template) => (
                        <option key={template.value} value={template.value}>
                          {template.label}
                        </option>
                      ))}
                    </Select>
                  </label>
                  <Button type="submit" variant="primary" className="self-end" icon={<Plus size={15} />} disabled={saving || !newPageName.trim()}>
                    新建
                  </Button>
                </form>
              </div>
              <div className="grid gap-3 lg:grid-cols-[1fr_1.4fr]">
                <form onSubmit={updateAccess} className="grid gap-2 md:grid-cols-[1fr_auto]">
                  <label className="block">
                    <span className="mb-1 block text-xs font-medium text-ink/55">应用可见性</span>
                    <Select value={accessDraft} onChange={(event) => setAccessDraft(event.target.value)}>
                      <option value="workspace">工作区成员可见</option>
                      <option value="private">仅应用成员可见</option>
                    </Select>
                  </label>
                  <Button type="submit" variant="secondary" className="self-end" disabled={saving || accessDraft === (app?.visibility ?? "workspace")}>
                    保存权限
                  </Button>
                  <div className="md:col-span-2 rounded-md border border-line bg-white">
                    {(app?.members ?? []).length === 0 ? (
                      <div className="px-3 py-3 text-xs text-ink/45">暂无应用成员</div>
                    ) : (
                      <div className="divide-y divide-line">
                        {(app?.members ?? []).map((member) => (
                          <div key={member.id} className="grid grid-cols-[1fr_auto_auto] items-center gap-2 px-3 py-2">
                            <div className="min-w-0">
                              <div className="truncate text-sm font-medium text-ink">{member.user?.name ?? member.user?.email ?? member.userId}</div>
                              <div className="truncate text-xs text-ink/50">{member.user?.email ?? member.userId}</div>
                            </div>
                            <span className="rounded border border-line bg-paper px-2 py-1 text-xs font-medium text-ink/60">{memberRoleLabel(member.role)}</span>
                            <button
                              type="button"
                              className="rounded p-1 text-ink/40 hover:bg-berry/10 hover:text-berry disabled:cursor-not-allowed disabled:opacity-40"
                              title="移除成员"
                              disabled={saving}
                              onClick={() => void removeMember(member)}
                            >
                              <Trash2 size={15} />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </form>
                <form onSubmit={upsertMember} className="grid gap-2 md:grid-cols-[1fr_120px_auto]">
                  <label className="block">
                    <span className="mb-1 block text-xs font-medium text-ink/55">添加应用成员</span>
                    <Input placeholder="成员邮箱" value={memberDraft.email} onChange={(event) => setMemberDraft((current) => ({ ...current, email: event.target.value }))} />
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-xs font-medium text-ink/55">角色</span>
                    <Select value={memberDraft.role} onChange={(event) => setMemberDraft((current) => ({ ...current, role: event.target.value }))}>
                      <option value="viewer">查看者</option>
                      <option value="editor">编辑者</option>
                      <option value="manager">管理者</option>
                    </Select>
                  </label>
                  <Button type="submit" variant="secondary" className="self-end" disabled={saving || !memberDraft.email.trim()}>
                    授权
                  </Button>
                </form>
              </div>
              <form onSubmit={createBlock} className="mt-3 grid gap-2 md:grid-cols-[150px_130px_1fr_1.5fr_auto]">
                <Select
                  value={draft.type}
                  onChange={(event) => {
                    const type = event.target.value as EditableBlockType
                    setDraft((current) => ({
                      ...current,
                      type,
                      title: !current.title || current.title === "说明" || current.title === blockTypeLabel(current.type) ? (type === "recordList" ? "最近记录" : blockTypeLabel(type)) : current.title
                    }))
                  }}
                >
                  {editableBlockTypes.map((type) => (
                    <option key={type.value} value={type.value}>
                      {type.label}
                    </option>
                  ))}
                </Select>
                <Select aria-label="区块宽度" value={draft.width} onChange={(event) => setDraft((current) => ({ ...current, width: asBlockWidth(event.target.value) }))}>
                  {blockWidths.map((width) => (
                    <option key={width.value} value={width.value}>
                      {width.label}
                    </option>
                  ))}
                </Select>
                <Input placeholder="区块标题" value={draft.title} onChange={(event) => setDraft((current) => ({ ...current, title: event.target.value }))} />
                {draft.type === "text" ? (
                  <Input placeholder="文本内容" value={draft.body} onChange={(event) => setDraft((current) => ({ ...current, body: event.target.value }))} />
                ) : draft.type === "recordList" ? (
                  <div className="grid gap-2 sm:grid-cols-[1fr_1fr_96px]">
                    <Select
                      value={draftTable?.tableId ?? ""}
                      disabled={appTables.length === 0}
                      onChange={(event) => {
                        const nextTable = tableForConfig(appTables, event.target.value)
                        const nextView = viewForConfig(nextTable, undefined)
                        setDraft((current) => ({ ...current, tableId: nextTable?.tableId ?? "", viewId: nextView?.id ?? "" }))
                      }}
                    >
                      {appTables.length === 0 ? <option value="">暂无业务表</option> : null}
                      {appTables.map((table) => (
                        <option key={table.tableId} value={table.tableId}>
                          {table.name}
                        </option>
                      ))}
                    </Select>
                    <Select
                      value={draftView?.id ?? ""}
                      disabled={!draftTable}
                      onChange={(event) => setDraft((current) => ({ ...current, viewId: event.target.value }))}
                    >
                      {(draftTable?.views ?? []).map((view) => (
                        <option key={view.id} value={view.id}>
                          {view.name}
                        </option>
                      ))}
                    </Select>
                    <Input
                      aria-label="记录数量"
                      type="number"
                      min={1}
                      max={20}
                      value={draft.limit}
                      onChange={(event) => setDraft((current) => ({ ...current, limit: asLimit(event.target.value, current.limit) }))}
                    />
                  </div>
                ) : (
                  <div className="flex items-center rounded-md border border-dashed border-line bg-white px-3 text-sm text-ink/45">{blockTypeLabel(draft.type)}</div>
                )}
                <Button type="submit" variant="primary" icon={<Plus size={15} />} disabled={saving || (draft.type === "recordList" && appTables.length === 0)}>
                  添加
                </Button>
              </form>
            </div>
          ) : null}
          {blocks.length ? (
            <div className="grid gap-3 bg-paper p-3 md:grid-cols-12">
              {blocks.map((block, index) => (
                <div key={block.id} className={`min-w-0 overflow-hidden rounded-md border border-line bg-white ${blockWidthClass(asBlockWidth(block.config.width))}`}>
                  {editing ? (
                    <div className="grid gap-2 border-b border-line bg-paper px-5 py-2 md:grid-cols-[1fr_auto]">
                      <div className="grid gap-2 md:grid-cols-[160px_1fr_140px]">
                        <div className="flex items-center gap-2 text-xs font-medium text-ink/55">
                          {blockIcon(block.type)}
                          <span>{blockTypeLabel(block.type)}</span>
                        </div>
                        <Input
                          aria-label={`${block.title ?? block.type} 标题`}
                          defaultValue={block.title ?? ""}
                          onBlur={(event) => {
                            const title = event.currentTarget.value.trim()
                            if (title && title !== block.title) void updateBlock(block, { title })
                          }}
                        />
                        <label className="block">
                          <span className="sr-only">区块宽度</span>
                          <Select
                            aria-label={`${block.title ?? block.type} 宽度`}
                            value={asBlockWidth(block.config.width)}
                            disabled={saving}
                            onChange={(event) => void updateBlock(block, { config: mergeBlockConfig(block, { width: event.target.value }) })}
                          >
                            {blockWidths.map((width) => (
                              <option key={width.value} value={width.value}>
                                {width.label}
                              </option>
                            ))}
                          </Select>
                        </label>
                        {block.type === "text" ? (
                          <Textarea
                            aria-label={`${block.title ?? "文本"} 内容`}
                            className="md:col-span-3"
                            defaultValue={blockBody(block)}
                            onBlur={(event) => {
                              const body = event.currentTarget.value
                              if (body !== blockBody(block)) void updateBlock(block, { config: mergeBlockConfig(block, { body }) })
                            }}
                          />
                        ) : null}
                        {block.type === "recordList" ? (
                          <RecordListConfigEditor
                            block={block}
                            tables={appTables}
                            saving={saving}
                            onUpdate={(config) => void updateBlock(block, { config })}
                          />
                        ) : null}
                      </div>
                      <div className="flex items-start justify-end gap-1">
                        <Button title="上移" variant="ghost" className="w-9 px-0" icon={<ArrowUp size={15} />} disabled={saving || index === 0} onClick={() => void moveBlock(block, -1)} />
                        <Button title="下移" variant="ghost" className="w-9 px-0" icon={<ArrowDown size={15} />} disabled={saving || index === blocks.length - 1} onClick={() => void moveBlock(block, 1)} />
                        <Button title="删除区块" variant="ghost" className="w-9 px-0 text-berry" icon={<Trash2 size={15} />} disabled={saving} onClick={() => void deleteBlock(block)} />
                      </div>
                    </div>
                  ) : null}
                  <BlockView appId={appId} block={block} tables={appTables} />
                </div>
              ))}
            </div>
          ) : (
            <p className="px-5 py-8 text-sm text-ink/60">暂无页面区块。</p>
          )}
        </div>
      </section>
    </AppShell>
  )
}
