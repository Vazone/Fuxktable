"use client"

import { BarChart3 } from "lucide-react"
import { clsx } from "clsx"
import { toneBarClass, toneForFieldValue } from "@/components/grid/field-value-display"
import { semantic } from "@/components/grid/grid-field-utils"
import type { DataRecord, Field } from "@/lib/types"

export function GridInsightPanel({ fields, records }: { fields: Field[]; records: DataRecord[] }) {
  const statusField = fields.find((field) => field.type === "singleSelect" && semantic(field).role === "status") ?? fields.find((field) => field.type === "singleSelect")
  const doneField = fields.find((field) => field.type === "checkbox" && semantic(field).role === "completed") ?? fields.find((field) => field.type === "checkbox")
  const doneCount = doneField ? records.filter((record) => Boolean(record.values[doneField.id])).length : 0
  const options = statusField?.config.options ?? []

  return (
    <div className="border-t border-line p-3">
      <div className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase text-ink/50">
        <BarChart3 size={14} />
        数据洞察
      </div>
      {doneField ? (
        <div className="mb-3">
          <div className="mb-1 flex justify-between text-xs text-ink/55">
            <span>完成率</span>
            <span>{records.length ? Math.round((doneCount / records.length) * 100) : 0}%</span>
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-line">
            <div className="h-full bg-moss" style={{ width: `${records.length ? (doneCount / records.length) * 100 : 0}%` }} />
          </div>
        </div>
      ) : null}
      <div className="space-y-2">
        {statusField && options.length > 0 ? (
          options.slice(0, 5).map((option) => {
            const count = records.filter((record) => record.values[statusField.id] === option.id).length
            return (
              <div key={option.id}>
                <div className="mb-1 flex justify-between text-xs text-ink/55">
                  <span className="truncate">{option.label}</span>
                  <span>{count}</span>
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-line">
                  <div className={clsx("h-full", toneBarClass(toneForFieldValue(statusField, option.id)))} style={{ width: `${records.length ? (count / records.length) * 100 : 0}%` }} />
                </div>
              </div>
            )
          })
        ) : (
          <p className="text-xs text-ink/45">暂无状态字段</p>
        )}
      </div>
    </div>
  )
}
