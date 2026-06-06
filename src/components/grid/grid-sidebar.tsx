"use client"

import Link from "next/link"
import { CalendarDays, ChartGantt, ClipboardList, Database, Grid3X3, Kanban, LayoutDashboard, Rows3, Settings2 } from "lucide-react"
import type { ReactNode } from "react"
import { ActivityPanel } from "@/components/grid/activity-panel"
import { GridInsightPanel } from "@/components/grid/grid-insight-panel"
import { Button } from "@/components/ui/button"
import type { GridViewType } from "@/components/grid/use-grid-view-actions"
import type { Activity, DataRecord, Field, Table, View } from "@/lib/types"

function viewIcon(type: string, size = 14) {
  if (type === "kanban") return <Kanban size={size} />
  if (type === "calendar") return <CalendarDays size={size} />
  if (type === "gantt") return <ChartGantt size={size} />
  if (type === "dashboard") return <LayoutDashboard size={size} />
  if (type === "form") return <ClipboardList size={size} />
  return <Grid3X3 size={size} />
}

const createViewActions: Array<{ type: GridViewType; title: string; icon: ReactNode }> = [
  { type: "grid", title: "新表格视图", icon: <Grid3X3 size={14} /> },
  { type: "kanban", title: "新看板视图", icon: <Kanban size={14} /> },
  { type: "calendar", title: "新日历视图", icon: <CalendarDays size={14} /> },
  { type: "gantt", title: "新甘特视图", icon: <ChartGantt size={14} /> },
  { type: "dashboard", title: "新仪表盘", icon: <LayoutDashboard size={14} /> },
  { type: "form", title: "新表单视图", icon: <ClipboardList size={14} /> }
]

export function GridSidebar({
  table,
  tableId,
  fields,
  records,
  views,
  currentView,
  total,
  hiddenCount,
  activities,
  onCreateView
}: {
  table: Table | null
  tableId: string
  fields: Field[]
  records: DataRecord[]
  views: View[]
  currentView?: View
  total: number
  hiddenCount: number
  activities: Activity[]
  onCreateView: (type: GridViewType) => void
}) {
  return (
    <aside className="hidden w-64 shrink-0 border-r border-line bg-white md:flex md:flex-col">
      <div className="border-b border-line p-3">
        <Link href={table?.baseId ? `/bases/${table.baseId}` : "/workspaces"} className="flex items-center gap-2 text-sm font-semibold text-ink">
          <Database size={16} className="text-sky" />
          <span className="truncate">{table?.base?.name ?? "业务库"}</span>
        </Link>
        <p className="mt-1 truncate text-xs text-ink/50">{table?.base?.workspace?.name ?? "工作区"}</p>
      </div>

      <div className="border-b border-line p-3">
        <div className="mb-2 flex items-center justify-between">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase text-ink/50">
            <Rows3 size={14} />
            视图
          </div>
          <div className="grid grid-cols-3 gap-1">
            {createViewActions.map((action) => (
              <Button key={action.type} title={action.title} variant="ghost" icon={action.icon} onClick={() => onCreateView(action.type)} />
            ))}
          </div>
        </div>
        <div className="space-y-1">
          {views.map((view) => (
            <Link
              key={view.id}
              href={`/tables/${tableId}/views/${view.id}`}
              className={`flex items-center gap-2 rounded-md px-3 py-2 text-sm ${
                view.id === currentView?.id ? "bg-ink text-white" : "text-ink/80 hover:bg-paper"
              }`}
            >
              {viewIcon(view.type)}
              <span className="truncate">{view.name}</span>
            </Link>
          ))}
        </div>
      </div>

      <div className="p-3">
        <div className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase text-ink/50">
          <Settings2 size={14} />
          数据维度
        </div>
        <div className="grid grid-cols-3 gap-2 text-center text-xs">
          <div className="rounded-md border border-line bg-paper px-2 py-2">
            <div className="text-base font-semibold text-ink">{fields.length}</div>
            <div className="text-ink/50">字段</div>
          </div>
          <div className="rounded-md border border-line bg-paper px-2 py-2">
            <div className="text-base font-semibold text-ink">{total}</div>
            <div className="text-ink/50">记录</div>
          </div>
          <div className="rounded-md border border-line bg-paper px-2 py-2">
            <div className="text-base font-semibold text-ink">{hiddenCount}</div>
            <div className="text-ink/50">隐藏</div>
          </div>
        </div>
      </div>

      <GridInsightPanel fields={fields} records={records} />
      <ActivityPanel activities={activities} />
    </aside>
  )
}
