"use client"

import { FormEvent, useEffect, useState } from "react"
import { ClipboardList } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input, Select, Textarea } from "@/components/ui/input"
import { APP_NAME } from "@/lib/brand"
import type { Field, ViewConfig } from "@/lib/types"

interface PublicFormPayload {
  share: {
    token: string
    title: string
    description: string
    submitLabel: string
    enabled: boolean
  }
  table: {
    id: string
    name: string
    icon?: string | null
    workspaceName?: string
  }
  view: {
    id: string
    name: string
    config: ViewConfig
  }
  fields: Field[]
}

function inputValue(value: unknown) {
  if (value === null || value === undefined) return ""
  if (typeof value === "boolean") return value ? "true" : "false"
  if (Array.isArray(value)) return value.join(",")
  return String(value)
}

function normalizeValue(field: Field, raw: string | boolean | string[]) {
  if (field.type === "checkbox") return raw === true || raw === "true"
  if (field.type === "number") return raw === "" ? null : Number(raw)
  if (field.type === "multiSelect" || field.type === "user" || field.type === "attachment" || field.type === "linkRecord") {
    return Array.isArray(raw)
      ? raw
      : String(raw)
          .split(",")
          .map((item) => item.trim())
          .filter(Boolean)
  }
  return raw === "" ? null : raw
}

function FieldInput({ field, value, onChange }: { field: Field; value: unknown; onChange: (value: string | boolean | string[]) => void }) {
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

export function PublicFormClient({ token }: { token: string }) {
  const [form, setForm] = useState<PublicFormPayload | null>(null)
  const [values, setValues] = useState<Record<string, unknown>>({})
  const [error, setError] = useState("")
  const [submitted, setSubmitted] = useState(false)
  const [busy, setBusy] = useState(true)

  useEffect(() => {
    async function load() {
      setBusy(true)
      setError("")
      try {
        const response = await fetch(`/api/public/forms/${token}`)
        const data = await response.json()
        if (!response.ok) throw new Error(data?.error?.message ?? "表单不可用")
        setForm(data)
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err))
      } finally {
        setBusy(false)
      }
    }
    void load()
  }, [token])

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!form) return
    setBusy(true)
    setError("")
    setSubmitted(false)
    try {
      const normalizedValues = Object.fromEntries(
        Object.entries(values).map(([fieldId, value]) => {
          const field = form.fields.find((item) => item.id === fieldId)
          return [fieldId, field ? normalizeValue(field, value as string | boolean | string[]) : value]
        })
      )
      const response = await fetch(`/api/public/forms/${token}/submissions`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ values: normalizedValues })
      })
      const data = await response.json()
      if (!response.ok) throw new Error(data?.error?.message ?? "提交失败")
      setValues({})
      setSubmitted(true)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="min-h-screen bg-[#eee9e1] px-4 py-8">
      <div className="mx-auto w-full max-w-3xl">
        <div className="mb-4 flex items-center gap-2 text-sm font-semibold text-ink">
          <span className="flex size-8 items-center justify-center rounded-md bg-ink text-white">
            <ClipboardList size={16} />
          </span>
          {APP_NAME}
        </div>

        <form onSubmit={submit} className="rounded-md border border-line bg-white p-5 shadow-soft">
          {busy && !form ? <p className="text-sm text-ink/55">加载中</p> : null}
          {form ? (
            <>
              <div className="mb-5 border-b border-line pb-4">
                <p className="mb-1 truncate text-xs text-ink/45">{form.table.workspaceName ?? form.table.name}</p>
                <h1 className="text-xl font-semibold text-ink">{form.share.title}</h1>
                <p className="mt-1 text-sm leading-6 text-ink/55">{form.share.description}</p>
              </div>
              <div className="space-y-4">
                {form.fields.filter((field) => field.type !== "lookup" && field.type !== "rollup" && field.type !== "formula").map((field) => (
                  <label key={field.id} className="block">
                    <span className="mb-1 flex items-center gap-2 text-sm font-medium text-ink">
                      {field.name}
                      {field.isRequired ? <span className="text-berry">*</span> : null}
                    </span>
                    <FieldInput field={field} value={values[field.id]} onChange={(value) => setValues((draft) => ({ ...draft, [field.id]: value }))} />
                  </label>
                ))}
              </div>
              <div className="mt-5 flex flex-wrap items-center gap-3">
                <Button type="submit" variant="primary" icon={<ClipboardList size={16} />} disabled={busy}>
                  {form.share.submitLabel}
                </Button>
                {submitted ? <span className="text-sm text-moss">已提交</span> : null}
              </div>
            </>
          ) : null}
          {error ? <p className="mt-4 rounded-md bg-berry/10 px-3 py-2 text-sm text-berry">{error}</p> : null}
        </form>
      </div>
    </main>
  )
}
