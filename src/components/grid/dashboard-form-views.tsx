"use client"

import { FormEvent, useState } from "react"
import { clsx } from "clsx"
import { BarChart3, ClipboardList, LayoutDashboard } from "lucide-react"
import { FieldValueDisplay, toneBarClass, toneForFieldValue } from "@/components/grid/field-value-display"
import { defaultEndDateField, inputValue, normalizeValue, semantic, visibleFields } from "@/components/grid/grid-field-utils"
import { Button } from "@/components/ui/button"
import { Input, Select, Textarea } from "@/components/ui/input"
import type { DataRecord, Field, ViewConfig } from "@/lib/types"

export function DashboardView({ fields, records, config }: { fields: Field[]; records: DataRecord[]; config: ViewConfig }) {
  const groupField =
    fields.find((field) => field.id === config.dashboard?.groupFieldId) ??
    fields.find((field) => field.type === "singleSelect" && ["status", "salesStage", "approvalState"].includes(semantic(field).role ?? "")) ??
    fields.find((field) => field.type === "singleSelect")
  const metricField = fields.find((field) => field.id === config.dashboard?.metricFieldId) ?? fields.find((field) => field.type === "number" || field.type === "formula" || field.type === "rollup")
  const doneField = fields.find((field) => field.type === "checkbox" && semantic(field).role === "completed") ?? fields.find((field) => field.type === "checkbox")
  const dateField = fields.find((field) => field.id === config.dashboard?.dateFieldId) ?? defaultEndDateField(fields)
  const doneCount = doneField ? records.filter((record) => Boolean(record.values[doneField.id])).length : 0
  const metricTotal = metricField ? records.reduce((sum, record) => sum + (Number(record.values[metricField.id]) || 0), 0) : 0
  const options = groupField?.config.options ?? []
  const grouped = groupField
    ? options.map((option) => ({ id: option.id, label: option.label, count: records.filter((record) => record.values[groupField.id] === option.id).length }))
    : []
  const maxCount = Math.max(1, ...grouped.map((item) => item.count))
  const datedCount = dateField ? records.filter((record) => Boolean(record.values[dateField.id])).length : 0

  return (
    <div className="p-4">
      <div className="grid gap-3 md:grid-cols-4">
        <div className="rounded-md border border-line bg-white p-4 shadow-soft">
          <p className="text-xs text-ink/45">记录总数</p>
          <div className="mt-2 text-2xl font-semibold text-ink">{records.length}</div>
        </div>
        <div className="rounded-md border border-line bg-white p-4 shadow-soft">
          <p className="text-xs text-ink/45">完成率</p>
          <div className="mt-2 text-2xl font-semibold text-ink">{records.length ? Math.round((doneCount / records.length) * 100) : 0}%</div>
        </div>
        <div className="rounded-md border border-line bg-white p-4 shadow-soft">
          <p className="text-xs text-ink/45">{metricField?.name ?? "数值汇总"}</p>
          <div className="mt-2 text-2xl font-semibold text-ink">{metricField ? metricTotal : "-"}</div>
        </div>
        <div className="rounded-md border border-line bg-white p-4 shadow-soft">
          <p className="text-xs text-ink/45">有排期记录</p>
          <div className="mt-2 text-2xl font-semibold text-ink">{datedCount}</div>
        </div>
      </div>

      <div className="mt-3 grid gap-3 xl:grid-cols-[1.2fr_0.8fr]">
        <section className="rounded-md border border-line bg-white p-4 shadow-soft">
          <div className="mb-4 flex items-center gap-2">
            <BarChart3 size={16} className="text-sky" />
            <h2 className="text-sm font-semibold text-ink">{groupField?.name ?? "分组统计"}</h2>
          </div>
          <div className="space-y-3">
            {grouped.length > 0 ? (
              grouped.map((item) => (
                <div key={item.id}>
                  <div className="mb-1 flex justify-between text-sm text-ink/70">
                    {groupField ? <FieldValueDisplay field={groupField} value={item.id} /> : <span>{item.label}</span>}
                    <span>{item.count}</span>
                  </div>
                  <div className="h-7 overflow-hidden rounded bg-paper">
                    <div className={clsx("flex h-full items-center px-2 text-xs font-medium text-white", groupField ? toneBarClass(toneForFieldValue(groupField, item.id)) : "bg-sky")} style={{ width: `${(item.count / maxCount) * 100}%` }}>
                      {item.count ? item.count : ""}
                    </div>
                  </div>
                </div>
              ))
            ) : (
              <p className="text-sm text-ink/45">暂无可统计的单选字段</p>
            )}
          </div>
        </section>

        <section className="rounded-md border border-line bg-white p-4 shadow-soft">
          <div className="mb-4 flex items-center gap-2">
            <LayoutDashboard size={16} className="text-moss" />
            <h2 className="text-sm font-semibold text-ink">实时概览</h2>
          </div>
          <div className="space-y-3 text-sm">
            <div>
              <div className="mb-1 flex justify-between text-ink/60">
                <span>完成</span>
                <span>{doneCount}/{records.length}</span>
              </div>
              <div className="h-2 overflow-hidden rounded bg-line">
                <div className="h-full bg-moss" style={{ width: `${records.length ? (doneCount / records.length) * 100 : 0}%` }} />
              </div>
            </div>
            <div className="rounded-md bg-paper p-3 text-ink/60">
              数据来自当前视图筛选结果，会随筛选、排序和记录更新同步刷新。
            </div>
          </div>
        </section>
      </div>
    </div>
  )
}

function FormFieldInput({
  field,
  value,
  onChange
}: {
  field: Field
  value: unknown
  onChange: (value: string | boolean | string[]) => void
}) {
  if (field.type === "checkbox") {
    return <input type="checkbox" checked={Boolean(value)} onChange={(event) => onChange(event.target.checked)} />
  }
  if (field.type === "singleSelect") {
    return (
      <Select value={inputValue(value)} onChange={(event) => onChange(event.target.value)}>
        <option value="">未选择</option>
        {(field.config.options ?? []).map((option) => (
          <option key={option.id} value={option.id}>
            {option.label}
          </option>
        ))}
      </Select>
    )
  }
  if (field.type === "multiSelect") {
    const selected = Array.isArray(value) ? (value as string[]) : []
    return (
      <select
        multiple
        className="min-h-24 w-full rounded-md border border-line bg-white px-3 py-2 text-sm outline-none focus:border-moss focus:ring-2 focus:ring-moss/15"
        value={selected}
        onChange={(event) => onChange(Array.from(event.currentTarget.selectedOptions).map((option) => option.value))}
      >
        {(field.config.options ?? []).map((option) => (
          <option key={option.id} value={option.id}>
            {option.label}
          </option>
        ))}
      </select>
    )
  }
  if (field.type === "longText") {
    return <Textarea value={inputValue(value)} onChange={(event) => onChange(event.target.value)} />
  }
  return (
    <Input
      type={field.type === "number" ? "number" : field.type === "date" ? "date" : "text"}
      value={inputValue(value)}
      onChange={(event) => onChange(event.target.value)}
    />
  )
}

export function FormCaptureView({
  fields,
  config,
  onSubmitRecord
}: {
  fields: Field[]
  config: ViewConfig
  onSubmitRecord: (values: Record<string, unknown>) => Promise<void>
}) {
  const formFields = visibleFields(fields, config).filter((field) => field.type !== "lookup" && field.type !== "rollup" && field.type !== "formula" && (!field.isPrimary || field.type !== "attachment"))
  const [values, setValues] = useState<Record<string, unknown>>({})
  const [submitted, setSubmitted] = useState(false)

  async function submit(event: FormEvent) {
    event.preventDefault()
    const normalizedValues = Object.fromEntries(
      Object.entries(values).map(([fieldId, value]) => {
        const field = fields.find((item) => item.id === fieldId)
        return [fieldId, field ? normalizeValue(field, value as string | boolean | string[]) : value]
      })
    )
    await onSubmitRecord(normalizedValues)
    setValues({})
    setSubmitted(true)
    window.setTimeout(() => setSubmitted(false), 1800)
  }

  return (
    <div className="mx-auto w-full max-w-3xl p-4">
      <form onSubmit={submit} className="rounded-md border border-line bg-white p-5 shadow-soft">
        <div className="mb-5 border-b border-line pb-4">
          <h2 className="text-lg font-semibold text-ink">表单收集</h2>
          <p className="mt-1 text-sm text-ink/55">{config.form?.description ?? "提交后会写入当前数据表"}</p>
        </div>
        <div className="space-y-4">
          {formFields.map((field) => (
            <label key={field.id} className="block">
              <span className="mb-1 flex items-center gap-2 text-sm font-medium text-ink">
                {field.name}
                {field.isRequired ? <span className="text-berry">*</span> : null}
              </span>
              <FormFieldInput field={field} value={values[field.id]} onChange={(value) => setValues((draft) => ({ ...draft, [field.id]: value }))} />
            </label>
          ))}
        </div>
        <div className="mt-5 flex items-center gap-3">
          <Button type="submit" variant="primary" icon={<ClipboardList size={16} />}>
            {config.form?.submitLabel ?? "提交"}
          </Button>
          {submitted ? <span className="text-sm text-moss">已提交</span> : null}
        </div>
      </form>
    </div>
  )
}
