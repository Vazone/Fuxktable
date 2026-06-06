"use client"

import { clsx } from "clsx"
import { CalendarDays, ChartGantt, Kanban, MessageSquare, Plus, Trash2 } from "lucide-react"
import { FieldValueDisplay, fieldValueText, toneBarClass, toneForFieldValue, toneSurfaceClass } from "@/components/grid/field-value-display"
import { defaultDateField, defaultEndDateField, defaultKanbanGroupField, defaultStartDateField, semantic, visibleFields } from "@/components/grid/grid-field-utils"
import type { DataRecord, Field, RecordOption, ViewConfig } from "@/lib/types"

type CommitValue = string | boolean | string[]
type RelationLookups = Record<string, Record<string, RecordOption>>

function displayValue(field: Field, value: unknown, relationLookups?: RelationLookups) {
  return fieldValueText(field, value, relationLookups?.[field.id])
}

function dateKey(date: Date) {
  const month = String(date.getMonth() + 1).padStart(2, "0")
  const day = String(date.getDate()).padStart(2, "0")
  return `${date.getFullYear()}-${month}-${day}`
}

function parseDateValue(value: unknown) {
  if (typeof value !== "string" || Number.isNaN(Date.parse(value))) return null
  return new Date(`${value.slice(0, 10)}T00:00:00`)
}

function daysBetween(start: Date, end: Date) {
  return Math.round((dateKey(end) === dateKey(start) ? 0 : end.getTime() - start.getTime()) / 86400000)
}

function kanbanKey(field: Field, value: unknown) {
  if (value === null || value === undefined || value === "") return "__empty"
  if (field.type === "checkbox") return value ? "true" : "false"
  return String(value)
}

function kanbanChoices(field: Field, records: DataRecord[], relationLookups?: RelationLookups) {
  if (field.type === "singleSelect") {
    const choices = new Map((field.config.options ?? []).map((option) => [option.id, option.label]))
    for (const record of records) {
      const key = kanbanKey(field, record.values[field.id])
      if (!choices.has(key)) choices.set(key, key === "__empty" ? "未分类" : displayValue(field, record.values[field.id], relationLookups))
    }
    if (!choices.has("__empty")) choices.set("__empty", "未分类")
    return [...choices].map(([id, label]) => ({ id, label }))
  }
  if (field.type === "checkbox") {
    return [
      { id: "false", label: "未完成" },
      { id: "true", label: "已完成" }
    ]
  }

  const values = new Map<string, string>()
  for (const record of records) {
    const key = kanbanKey(field, record.values[field.id])
    values.set(key, key === "__empty" ? "未分类" : displayValue(field, record.values[field.id], relationLookups))
  }
  return [...values].map(([id, label]) => ({ id, label }))
}

function kanbanChoiceValue(field: Field, choiceId: string) {
  if (choiceId === "__empty") return ""
  if (field.type === "checkbox") return choiceId === "true"
  return choiceId
}

export function KanbanBoard({
  records,
  fields,
  config,
  relationLookups,
  onCommit,
  onDelete,
  onOpenRecord,
  onAddRecord
}: {
  records: DataRecord[]
  fields: Field[]
  config: ViewConfig
  relationLookups?: RelationLookups
  onCommit: (record: DataRecord, field: Field, value: CommitValue) => void
  onDelete: (record: DataRecord) => void
  onOpenRecord: (record: DataRecord) => void
  onAddRecord: () => void
}) {
  const visible = visibleFields(fields, config)
  const primary = fields.find((field) => field.isPrimary) ?? fields[0]
  const groupField = fields.find((field) => field.id === config.kanban?.groupFieldId) ?? defaultKanbanGroupField(fields)
  const titleField = fields.find((field) => field.id === config.kanban?.titleFieldId) ?? primary
  const detailFields = visible.filter((field) => field.id !== groupField?.id && field.id !== titleField?.id).slice(0, 3)
  const choices = groupField ? kanbanChoices(groupField, records, relationLookups) : [{ id: "all", label: "全部记录" }]
  const buckets = choices.map((choice) => ({
    ...choice,
    records: records.filter((record) => (groupField ? kanbanKey(groupField, record.values[groupField.id]) === choice.id : true))
  }))

  return (
    <div className="p-4">
      <div className="flex min-h-[520px] gap-3 overflow-x-auto pb-3">
        {buckets.map((bucket) => (
          <section
            key={bucket.id}
            className={clsx("flex w-72 shrink-0 flex-col rounded-md border bg-[#f8f7f3]", groupField ? toneSurfaceClass(toneForFieldValue(groupField, kanbanChoiceValue(groupField, bucket.id))) : "border-line")}
          >
            <div className="flex h-11 items-center justify-between border-b border-line px-3">
              <div className="min-w-0">
                {groupField ? (
                  <FieldValueDisplay field={groupField} value={kanbanChoiceValue(groupField, bucket.id)} relationOptions={relationLookups?.[groupField.id]} emptyText={bucket.label} />
                ) : (
                  <h2 className="truncate text-sm font-semibold text-ink">{bucket.label}</h2>
                )}
                <p className="text-xs text-ink/45">{bucket.records.length} 条记录</p>
              </div>
              <Kanban size={16} className="text-sky" />
            </div>
            <div className="min-h-0 flex-1 space-y-2 overflow-auto p-2">
              {bucket.records.length === 0 ? (
                <button
                  className="flex h-20 w-full items-center justify-center gap-2 rounded-md border border-dashed border-line bg-white text-sm text-ink/45 hover:bg-moss/5"
                  onClick={onAddRecord}
                >
                  <Plus size={15} />
                  新记录
                </button>
              ) : null}
              {bucket.records.map((record) => (
                <article key={record.id} className="rounded-md border border-line bg-white p-3 shadow-soft">
                  <div className="mb-3 flex items-start gap-2">
                    <div className="min-w-0 flex-1">
                      <h3 className="truncate text-sm font-semibold text-ink">
                        {titleField ? displayValue(titleField, record.values[titleField.id], relationLookups) : record.id}
                      </h3>
                      {groupField ? <p className="mt-1 truncate text-xs text-ink/45">{groupField.name}</p> : null}
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <button title="详情与评论" className="text-ink/45 hover:text-moss" onClick={() => onOpenRecord(record)}>
                        <MessageSquare size={15} />
                      </button>
                      <button title="删除" className="text-berry hover:text-berry/70" onClick={() => onDelete(record)}>
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </div>

                  {groupField ? (
                    <select
                      className="mb-3 h-8 w-full rounded-md border border-line bg-paper px-2 text-xs outline-none focus:border-moss"
                      value={kanbanKey(groupField, record.values[groupField.id])}
                      onChange={(event) => onCommit(record, groupField, event.target.value === "__empty" ? "" : event.target.value)}
                    >
                      {choices.map((choice) => (
                        <option key={choice.id} value={choice.id}>
                          {choice.label}
                        </option>
                      ))}
                    </select>
                  ) : null}

                  <div className="space-y-2">
                    {detailFields.map((field) => (
                      <div key={field.id} className="grid grid-cols-[76px_1fr] gap-2 text-xs">
                        <span className="truncate text-ink/45">{field.name}</span>
                        <FieldValueDisplay field={field} value={record.values[field.id]} relationOptions={relationLookups?.[field.id]} compact />
                      </div>
                    ))}
                  </div>
                </article>
              ))}
            </div>
          </section>
        ))}
      </div>
    </div>
  )
}

export function CalendarBoard({
  records,
  fields,
  config,
  relationLookups,
  onAddRecord
}: {
  records: DataRecord[]
  fields: Field[]
  config: ViewConfig
  relationLookups?: RelationLookups
  onAddRecord: () => void
}) {
  const dateField = fields.find((field) => field.id === config.calendar?.dateFieldId) ?? defaultDateField(fields)
  const titleField = fields.find((field) => field.id === config.calendar?.titleFieldId) ?? fields.find((field) => field.isPrimary) ?? fields[0]
  const statusField = fields.find((field) => field.type === "singleSelect" && semantic(field).role === "status") ?? fields.find((field) => field.type === "singleSelect")
  const today = new Date()
  const monthStart = new Date(today.getFullYear(), today.getMonth(), 1)
  const start = new Date(monthStart)
  start.setDate(monthStart.getDate() - monthStart.getDay())
  const days = Array.from({ length: 42 }, (_, index) => {
    const date = new Date(start)
    date.setDate(start.getDate() + index)
    return date
  })

  if (!dateField) {
    return (
      <div className="p-4">
        <button className="flex h-28 w-full items-center justify-center gap-2 rounded-md border border-dashed border-line bg-white text-sm text-ink/55" onClick={onAddRecord}>
          <CalendarDays size={16} />
          需要日期字段
        </button>
      </div>
    )
  }

  return (
    <div className="p-4">
      <div className="grid min-w-[980px] grid-cols-7 overflow-hidden rounded-md border border-line bg-white shadow-soft">
        {["日", "一", "二", "三", "四", "五", "六"].map((label) => (
          <div key={label} className="border-b border-r border-line bg-[#f8f7f3] px-3 py-2 text-xs font-semibold text-ink/55">
            {label}
          </div>
        ))}
        {days.map((date) => {
          const iso = dateKey(date)
          const dayRecords = records.filter((record) => record.values[dateField.id] === iso)
          const inMonth = date.getMonth() === today.getMonth()
          return (
            <section key={iso} className={`min-h-28 border-r border-t border-line p-2 ${inMonth ? "bg-white" : "bg-paper/60"}`}>
              <div className="mb-2 flex items-center justify-between text-xs">
                <span className={iso === dateKey(today) ? "font-semibold text-moss" : "text-ink/50"}>{date.getDate()}</span>
                {dayRecords.length ? <span className="rounded bg-moss/10 px-1.5 text-moss">{dayRecords.length}</span> : null}
              </div>
              <div className="space-y-1">
                {dayRecords.map((record) => (
                  <div key={record.id} className="rounded border border-line bg-[#fbfaf7] px-2 py-1 text-xs">
                    <div className="truncate font-medium text-ink">{titleField ? displayValue(titleField, record.values[titleField.id], relationLookups) : record.id}</div>
                    {statusField ? <FieldValueDisplay className="mt-1" field={statusField} value={record.values[statusField.id]} relationOptions={relationLookups?.[statusField.id]} compact /> : null}
                  </div>
                ))}
              </div>
            </section>
          )
        })}
      </div>
    </div>
  )
}

export function GanttBoard({
  records,
  fields,
  config,
  relationLookups,
  onAddRecord
}: {
  records: DataRecord[]
  fields: Field[]
  config: ViewConfig
  relationLookups?: RelationLookups
  onAddRecord: () => void
}) {
  const startField = fields.find((field) => field.id === config.gantt?.startFieldId) ?? defaultStartDateField(fields)
  const endField = fields.find((field) => field.id === config.gantt?.endFieldId) ?? defaultEndDateField(fields) ?? startField
  const titleField = fields.find((field) => field.id === config.gantt?.titleFieldId) ?? fields.find((field) => field.isPrimary) ?? fields[0]
  const groupField = fields.find((field) => field.id === config.gantt?.groupFieldId) ?? defaultKanbanGroupField(fields)

  if (!startField && !endField) {
    return (
      <div className="p-4">
        <button className="flex h-28 w-full items-center justify-center gap-2 rounded-md border border-dashed border-line bg-white text-sm text-ink/55" onClick={onAddRecord}>
          <ChartGantt size={16} />
          需要开始或截止日期字段
        </button>
      </div>
    )
  }

  const datedRecords = records
    .map((record) => {
      const start = parseDateValue(startField ? record.values[startField.id] : null)
      const end = parseDateValue(endField ? record.values[endField.id] : null) ?? start
      return start || end ? { record, start: start ?? end!, end: end ?? start! } : null
    })
    .filter((item): item is { record: DataRecord; start: Date; end: Date } => Boolean(item))
    .sort((a, b) => a.start.getTime() - b.start.getTime())

  const today = new Date()
  const minDate = datedRecords[0]?.start ?? today
  const maxDate = datedRecords.reduce((latest, item) => (item.end > latest ? item.end : latest), new Date(minDate.getTime() + 13 * 86400000))
  const totalDays = Math.min(45, Math.max(14, daysBetween(minDate, maxDate) + 1))
  const days = Array.from({ length: totalDays }, (_, index) => {
    const date = new Date(minDate)
    date.setDate(minDate.getDate() + index)
    return date
  })
  const gridTemplateColumns = `220px repeat(${days.length}, minmax(34px, 1fr))`

  return (
    <div className="p-4">
      <div className="min-w-[1080px] overflow-hidden rounded-md border border-line bg-white shadow-soft">
        <div className="grid border-b border-line bg-[#f8f7f3]" style={{ gridTemplateColumns }}>
          <div className="border-r border-line px-3 py-2 text-xs font-semibold text-ink/55">任务</div>
          {days.map((date) => (
            <div key={dateKey(date)} className="border-r border-line px-1 py-2 text-center text-[11px] text-ink/45">
              <div>{date.getDate()}</div>
              <div>{date.getMonth() + 1}月</div>
            </div>
          ))}
        </div>
        {datedRecords.length === 0 ? (
          <button className="flex h-24 w-full items-center justify-center gap-2 text-sm text-ink/55 hover:bg-moss/5" onClick={onAddRecord}>
            <Plus size={16} />
            暂无排期记录
          </button>
        ) : (
          datedRecords.map(({ record, start, end }) => {
            const barStart = Math.max(0, daysBetween(minDate, start))
            const barEnd = Math.min(days.length - 1, daysBetween(minDate, end < start ? start : end))
            return (
              <div key={record.id} className="grid min-h-12 border-b border-line" style={{ gridTemplateColumns }}>
                <div className="min-w-0 border-r border-line px-3 py-2">
                  <div className="truncate text-sm font-medium text-ink">{titleField ? displayValue(titleField, record.values[titleField.id], relationLookups) : record.id}</div>
                  {groupField ? <FieldValueDisplay className="mt-1" field={groupField} value={record.values[groupField.id]} relationOptions={relationLookups?.[groupField.id]} compact /> : null}
                </div>
                {days.map((date, index) => {
                  const active = index >= barStart && index <= barEnd
                  return (
                    <div key={dateKey(date)} className="flex items-center border-r border-line px-0.5">
                      {active ? <div className={clsx("h-5 w-full rounded", groupField ? toneBarClass(toneForFieldValue(groupField, record.values[groupField.id])) : "bg-moss")} /> : null}
                    </div>
                  )
                })}
              </div>
            )
          })
        )}
      </div>
    </div>
  )
}
