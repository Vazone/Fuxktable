"use client"

import { Link2, X } from "lucide-react"
import { clsx } from "clsx"
import type { ClipboardEvent } from "react"
import { relationOptionLabel } from "@/components/grid/relation-record-utils"
import type { Field, RecordOption } from "@/lib/types"

function selectedIds(value: unknown) {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string" && item.length > 0) : []
}

export function RelationRecordSelect({
  field,
  value,
  options,
  loading = false,
  onChange,
  onPasteCells
}: {
  field: Field
  value: unknown
  options: RecordOption[]
  loading?: boolean
  onChange: (value: string[]) => void
  onPasteCells?: (text: string) => void
}) {
  const ids = selectedIds(value)
  const selected = ids.map((id) => ({ id, label: relationOptionLabel(options, id) }))
  const available = options.filter((option) => !ids.includes(option.id))
  const isSingle = field.config.relationMode === "one"

  function handlePaste(event: ClipboardEvent<HTMLElement>) {
    const text = event.clipboardData.getData("text")
    if (!onPasteCells || (!text.includes("\t") && !text.includes("\n"))) return
    event.preventDefault()
    onPasteCells(text)
  }

  if (isSingle) {
    const currentId = ids[0] ?? ""
    const currentMissing = currentId && !options.some((option) => option.id === currentId)
    return (
      <div className="flex h-full items-center px-1" onPaste={handlePaste}>
        <select
          aria-label={`${field.name} 关联记录`}
          className="h-8 w-full rounded border border-transparent bg-transparent px-2 text-sm outline-none hover:border-line hover:bg-paper focus:border-moss focus:bg-white"
          value={currentId}
          disabled={loading && options.length === 0}
          onChange={(event) => onChange(event.target.value ? [event.target.value] : [])}
        >
          <option value="">{loading ? "加载中" : "未关联"}</option>
          {currentMissing ? <option value={currentId}>{relationOptionLabel(options, currentId)}</option> : null}
          {options.map((option) => (
            <option key={option.id} value={option.id}>
              {option.label}
            </option>
          ))}
        </select>
      </div>
    )
  }

  return (
    <div className="flex h-full min-w-0 items-center gap-1 px-1" onPaste={handlePaste}>
      {selected.slice(0, 2).map((option) => (
        <span key={option.id} className="inline-flex h-7 min-w-0 max-w-[118px] items-center gap-1 rounded border border-sky/25 bg-sky/10 px-1.5 text-xs font-medium text-sky">
          <Link2 size={12} className="shrink-0" />
          <span className="truncate">{option.label}</span>
          <button
            type="button"
            title="移除关联"
            className="shrink-0 rounded text-sky/70 hover:bg-sky/15 hover:text-sky"
            onClick={() => onChange(ids.filter((id) => id !== option.id))}
          >
            <X size={12} />
          </button>
        </span>
      ))}
      {selected.length > 2 ? (
        <span className="inline-flex h-7 shrink-0 items-center rounded border border-line bg-paper px-1.5 text-xs text-ink/55">+{selected.length - 2}</span>
      ) : null}
      <select
        aria-label={`${field.name} 添加关联`}
        className={clsx(
          "h-8 min-w-20 flex-1 rounded border border-transparent bg-transparent px-1.5 text-xs outline-none hover:border-line hover:bg-paper focus:border-moss focus:bg-white",
          selected.length > 0 ? "text-ink/55" : "text-ink/70"
        )}
        value=""
        disabled={(loading && options.length === 0) || available.length === 0}
        onChange={(event) => {
          if (!event.target.value) return
          onChange([...ids, event.target.value])
        }}
      >
        <option value="">{loading ? "加载中" : available.length > 0 ? "添加关联" : selected.length > 0 ? "已选完" : "暂无记录"}</option>
        {available.map((option) => (
          <option key={option.id} value={option.id}>
            {option.label}
          </option>
        ))}
      </select>
    </div>
  )
}
