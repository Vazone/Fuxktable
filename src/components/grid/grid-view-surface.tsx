"use client"

import { Rows3 } from "lucide-react"
import type { VirtualItem } from "@tanstack/react-virtual"
import type { RefObject } from "react"
import { CalendarBoard, GanttBoard, KanbanBoard } from "@/components/grid/board-views"
import { DashboardView, FormCaptureView } from "@/components/grid/dashboard-form-views"
import { GridDataTable } from "@/components/grid/grid-data-table"
import type { GridCellCommitValue } from "@/components/grid/grid-editable-cell"
import { GRID_RECORD_PAGE_SIZE } from "@/components/grid/use-grid-table-data"
import { Button } from "@/components/ui/button"
import type { DataRecord, Field, RecordOption, ViewConfig } from "@/lib/types"

type RelationLookups = Record<string, Record<string, RecordOption>>

export function GridViewSurface({
  scrollRef,
  currentViewType,
  records,
  fields,
  columns,
  config,
  gridTemplateColumns,
  minGridWidth,
  totalHeight,
  virtualRows,
  relationLookups,
  relationOptionsByField,
  relationLoadingByField,
  totalRecords,
  canLoadMoreRecords,
  loadingMore,
  busy,
  onAddRecord,
  onCreateRecord,
  onUpdateCell,
  onPasteCells,
  onOpenRecord,
  onDeleteRecord,
  onShowFields,
  onLoadMoreRecords
}: {
  scrollRef: RefObject<HTMLDivElement | null>
  currentViewType: string
  records: DataRecord[]
  fields: Field[]
  columns: Field[]
  config: ViewConfig
  gridTemplateColumns: string
  minGridWidth: number
  totalHeight: number
  virtualRows: VirtualItem[]
  relationLookups: RelationLookups
  relationOptionsByField: Record<string, RecordOption[]>
  relationLoadingByField: Record<string, boolean>
  totalRecords: number
  canLoadMoreRecords: boolean
  loadingMore: boolean
  busy: boolean
  onAddRecord: () => void
  onCreateRecord: (values: Record<string, unknown>) => Promise<void>
  onUpdateCell: (record: DataRecord, field: Field, value: GridCellCommitValue) => void
  onPasteCells: (recordIndex: number, fieldIndex: number, text: string) => void
  onOpenRecord: (record: DataRecord) => void
  onDeleteRecord: (record: DataRecord) => void
  onShowFields: () => void
  onLoadMoreRecords: () => void
}) {
  const remainingRecordCount = totalRecords - records.length

  return (
    <div className="min-h-0 flex-1 overflow-auto bg-[#eee9e1]" ref={scrollRef}>
      {currentViewType === "kanban" ? (
        <KanbanBoard
          records={records}
          fields={fields}
          config={config}
          relationLookups={relationLookups}
          onCommit={onUpdateCell}
          onDelete={onDeleteRecord}
          onOpenRecord={onOpenRecord}
          onAddRecord={onAddRecord}
        />
      ) : currentViewType === "calendar" ? (
        <CalendarBoard records={records} fields={fields} config={config} relationLookups={relationLookups} onAddRecord={onAddRecord} />
      ) : currentViewType === "gantt" ? (
        <GanttBoard records={records} fields={fields} config={config} relationLookups={relationLookups} onAddRecord={onAddRecord} />
      ) : currentViewType === "dashboard" ? (
        <DashboardView records={records} fields={fields} config={config} />
      ) : currentViewType === "form" ? (
        <FormCaptureView fields={fields} config={config} onSubmitRecord={onCreateRecord} />
      ) : (
        <GridDataTable
          records={records}
          columns={columns}
          gridTemplateColumns={gridTemplateColumns}
          minGridWidth={minGridWidth}
          totalHeight={totalHeight}
          virtualRows={virtualRows}
          relationOptionsByField={relationOptionsByField}
          relationLoadingByField={relationLoadingByField}
          onAddRecord={onAddRecord}
          onShowFields={onShowFields}
          onCommit={onUpdateCell}
          onPasteCells={onPasteCells}
          onOpenRecord={onOpenRecord}
          onDeleteRecord={onDeleteRecord}
        />
      )}

      {canLoadMoreRecords ? (
        <div className="flex items-center justify-center gap-3 px-4 pb-5">
          <span className="text-xs text-ink/50">还有 {remainingRecordCount} 条记录未加载</span>
          <Button variant="secondary" icon={<Rows3 size={16} />} onClick={onLoadMoreRecords} disabled={loadingMore || busy}>
            {loadingMore ? "加载中" : `继续加载 ${Math.min(GRID_RECORD_PAGE_SIZE, remainingRecordCount)} 条`}
          </Button>
        </div>
      ) : null}
    </div>
  )
}
