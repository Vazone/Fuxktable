"use client"

import { clsx } from "clsx"
import { useEffect, useState, type ClipboardEvent } from "react"
import { FieldValueDisplay, selectInputToneClass } from "@/components/grid/field-value-display"
import { inputValue } from "@/components/grid/grid-field-utils"
import { RelationRecordSelect } from "@/components/grid/relation-record-select"
import type { DataRecord, Field, RecordOption } from "@/lib/types"

export type GridCellCommitValue = string | boolean | string[]

export function GridEditableCell({
  record,
  field,
  relationOptions = [],
  relationLoading = false,
  onCommit,
  onPasteCells
}: {
  record: DataRecord
  field: Field
  relationOptions?: RecordOption[]
  relationLoading?: boolean
  onCommit: (record: DataRecord, field: Field, value: GridCellCommitValue) => void
  onPasteCells: (text: string) => void
}) {
  const [draft, setDraft] = useState(inputValue(record.values[field.id]))

  useEffect(() => {
    setDraft(inputValue(record.values[field.id]))
  }, [record.id, record.values, field.id])

  function handlePaste(event: ClipboardEvent<HTMLElement>) {
    const text = event.clipboardData.getData("text")
    if (!text.includes("\t") && !text.includes("\n")) return
    event.preventDefault()
    onPasteCells(text)
  }

  if (field.type === "checkbox") {
    const checked = Boolean(record.values[field.id])
    return (
      <label className="flex h-full items-center justify-center px-2" onPaste={handlePaste}>
        <input className="sr-only" type="checkbox" checked={checked} onChange={(event) => onCommit(record, field, event.target.checked)} />
        <span
          className={clsx(
            "inline-flex h-6 min-w-14 items-center justify-center rounded border px-2 text-xs font-medium",
            checked ? "border-moss/25 bg-moss/10 text-moss" : "border-line bg-paper text-ink/50"
          )}
        >
          {checked ? "是" : "否"}
        </span>
      </label>
    )
  }

  if (field.type === "singleSelect") {
    return (
      <select
        className={clsx("h-full w-full bg-transparent px-2 text-sm font-medium outline-none", selectInputToneClass(field, draft))}
        value={draft}
        onPaste={handlePaste}
        onChange={(event) => {
          setDraft(event.target.value)
          onCommit(record, field, event.target.value)
        }}
      >
        <option value="">未选择</option>
        {(field.config.options ?? []).map((option) => (
          <option key={option.id} value={option.id}>
            {option.label}
          </option>
        ))}
      </select>
    )
  }

  if (field.type === "linkRecord") {
    return (
      <RelationRecordSelect
        field={field}
        value={record.values[field.id]}
        options={relationOptions}
        loading={relationLoading}
        onChange={(value) => onCommit(record, field, value)}
        onPasteCells={onPasteCells}
      />
    )
  }

  if (field.type === "lookup" || field.type === "rollup" || field.type === "formula") {
    return (
      <div className="flex h-full min-w-0 items-center px-2" onPaste={handlePaste}>
        <FieldValueDisplay field={field} value={record.values[field.id]} compact />
      </div>
    )
  }

  if (field.type === "multiSelect") {
    const selected = Array.isArray(record.values[field.id]) ? (record.values[field.id] as string[]) : []
    return (
      <select
        multiple
        className="h-full w-full bg-transparent px-2 text-sm outline-none"
        value={selected}
        onPaste={handlePaste}
        onChange={(event) => {
          const values = Array.from(event.currentTarget.selectedOptions).map((option) => option.value)
          setDraft(values.join(","))
          onCommit(record, field, values)
        }}
      >
        {(field.config.options ?? []).map((option) => (
          <option key={option.id} value={option.id}>
            {option.label}
          </option>
        ))}
      </select>
    )
  }

  return (
    <input
      className={clsx("h-full w-full bg-transparent px-2 text-sm outline-none focus:bg-moss/5", draft ? "text-ink" : "text-ink/35")}
      type={field.type === "number" ? "number" : field.type === "date" ? "date" : "text"}
      value={draft}
      onPaste={handlePaste}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={() => {
        if (draft !== inputValue(record.values[field.id])) onCommit(record, field, draft)
      }}
      onKeyDown={(event) => {
        if (event.key === "Enter") event.currentTarget.blur()
        if (event.key === "Escape") {
          setDraft(inputValue(record.values[field.id]))
          event.currentTarget.blur()
        }
      }}
    />
  )
}
