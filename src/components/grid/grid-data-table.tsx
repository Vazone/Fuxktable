"use client"

import { MessageSquare, Plus, Trash2 } from "lucide-react"
import type { VirtualItem } from "@tanstack/react-virtual"
import { GridEditableCell, type GridCellCommitValue } from "@/components/grid/grid-editable-cell"
import { fieldMetaLabel } from "@/components/grid/grid-field-utils"
import type { DataRecord, Field, RecordOption } from "@/lib/types"

export function GridDataTable({
  records,
  columns,
  gridTemplateColumns,
  minGridWidth,
  totalHeight,
  virtualRows,
  relationOptionsByField,
  relationLoadingByField,
  onAddRecord,
  onShowFields,
  onCommit,
  onPasteCells,
  onOpenRecord,
  onDeleteRecord
}: {
  records: DataRecord[]
  columns: Field[]
  gridTemplateColumns: string
  minGridWidth: number
  totalHeight: number
  virtualRows: VirtualItem[]
  relationOptionsByField: Record<string, RecordOption[]>
  relationLoadingByField: Record<string, boolean>
  onAddRecord: () => void
  onShowFields: () => void
  onCommit: (record: DataRecord, field: Field, value: GridCellCommitValue) => void
  onPasteCells: (recordIndex: number, fieldIndex: number, text: string) => void
  onOpenRecord: (record: DataRecord) => void
  onDeleteRecord: (record: DataRecord) => void
}) {
  return (
    <div style={{ minWidth: minGridWidth }} className="relative p-4">
      <div className="overflow-hidden rounded-md border border-line bg-white shadow-soft">
        <div className="sticky top-0 z-10 grid border-b border-line bg-[#f8f7f3] text-sm font-semibold" style={{ gridTemplateColumns }}>
          <div className="flex h-11 items-center justify-center border-r border-line text-xs text-ink/45">#</div>
          {columns.map((field) => (
            <div key={field.id} className="flex h-11 min-w-0 items-center gap-2 border-r border-line px-2">
              <span className="truncate">{field.name}</span>
              <span className="rounded bg-ink/10 px-1.5 py-0.5 text-[11px] font-medium text-ink/55">{fieldMetaLabel(field)}</span>
            </div>
          ))}
          <button className="flex h-11 items-center justify-center text-ink/45 hover:bg-moss/10" title="字段" onClick={onShowFields}>
            <Plus size={16} />
          </button>
        </div>

        {records.length === 0 ? (
          <button className="flex h-24 w-full items-center justify-center gap-2 text-sm text-ink/55 hover:bg-moss/5" onClick={onAddRecord}>
            <Plus size={16} />
            暂无记录
          </button>
        ) : (
          <div style={{ height: totalHeight }} className="relative">
            {virtualRows.map((virtualRow) => {
              const record = records[virtualRow.index]
              return (
                <div
                  key={record.id}
                  className="absolute left-0 grid border-b border-line bg-white hover:bg-moss/5"
                  style={{
                    height: virtualRow.size,
                    transform: `translateY(${virtualRow.start}px)`,
                    gridTemplateColumns
                  }}
                >
                  <div className="flex items-center justify-center border-r border-line bg-[#fbfaf7] text-xs text-ink/45">{virtualRow.index + 1}</div>
                  {columns.map((field, fieldIndex) => (
                    <div key={field.id} className="min-w-0 border-r border-line">
                      <GridEditableCell
                        record={record}
                        field={field}
                        relationOptions={relationOptionsByField[field.id]}
                        relationLoading={relationLoadingByField[field.id]}
                        onCommit={onCommit}
                        onPasteCells={(text) => onPasteCells(virtualRow.index, fieldIndex, text)}
                      />
                    </div>
                  ))}
                  <div className="flex items-center justify-center">
                    <button title="详情与评论" className="flex h-full w-9 items-center justify-center text-ink/45 hover:bg-moss/10 hover:text-moss" onClick={() => onOpenRecord(record)}>
                      <MessageSquare size={15} />
                    </button>
                    <button title="删除" className="flex h-full w-9 items-center justify-center text-berry hover:bg-berry/10" onClick={() => onDeleteRecord(record)}>
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}
