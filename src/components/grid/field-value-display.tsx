import { Check, Clock, Link2, Minus } from "lucide-react"
import { clsx } from "clsx"
import type { Field, RecordOption } from "@/lib/types"

type Tone = "gray" | "sky" | "moss" | "gold" | "berry"

const toneStyles: Record<
  Tone,
  {
    badge: string
    dot: string
    bar: string
    input: string
    surface: string
  }
> = {
  gray: {
    badge: "border-line bg-paper text-ink/65",
    dot: "bg-ink/35",
    bar: "bg-ink/40",
    input: "bg-paper text-ink/70",
    surface: "border-line bg-paper"
  },
  sky: {
    badge: "border-sky/25 bg-sky/10 text-sky",
    dot: "bg-sky",
    bar: "bg-sky",
    input: "bg-sky/10 text-sky",
    surface: "border-sky/20 bg-sky/5"
  },
  moss: {
    badge: "border-moss/25 bg-moss/10 text-moss",
    dot: "bg-moss",
    bar: "bg-moss",
    input: "bg-moss/10 text-moss",
    surface: "border-moss/20 bg-moss/5"
  },
  gold: {
    badge: "border-gold/25 bg-gold/10 text-gold",
    dot: "bg-gold",
    bar: "bg-gold",
    input: "bg-gold/10 text-gold",
    surface: "border-gold/20 bg-gold/5"
  },
  berry: {
    badge: "border-berry/25 bg-berry/10 text-berry",
    dot: "bg-berry",
    bar: "bg-berry",
    input: "bg-berry/10 text-berry",
    surface: "border-berry/20 bg-berry/5"
  }
}

function semantic(field: Field) {
  const value = field.config?.semantic
  return value && typeof value === "object" ? (value as { format?: string; role?: string }) : {}
}

function normalizeTone(color?: string | null): Tone {
  if (color === "sky" || color === "moss" || color === "gold" || color === "berry" || color === "gray") return color
  return "gray"
}

function dateKey(date: Date) {
  const month = String(date.getMonth() + 1).padStart(2, "0")
  const day = String(date.getDate()).padStart(2, "0")
  return `${date.getFullYear()}-${month}-${day}`
}

function parseDate(value: unknown) {
  if (typeof value !== "string" || value.length < 10 || Number.isNaN(Date.parse(value))) return null
  return new Date(`${value.slice(0, 10)}T00:00:00`)
}

function daysFromToday(value: unknown) {
  const date = parseDate(value)
  if (!date) return null
  const today = new Date(`${dateKey(new Date())}T00:00:00`)
  return Math.round((date.getTime() - today.getTime()) / 86400000)
}

export function selectOptionForValue(field: Field, value: unknown) {
  if (typeof value !== "string") return undefined
  return field.config.options?.find((option) => option.id === value)
}

function linkedRecordText(value: unknown, relationOptions?: Record<string, RecordOption>) {
  if (!Array.isArray(value)) return ""
  return value
    .map((item) => {
      const id = String(item)
      return relationOptions?.[id]?.label ?? `记录 ${id.slice(0, 8)}`
    })
    .join(", ")
}

export function fieldValueText(field: Field, value: unknown, relationOptions?: Record<string, RecordOption>) {
  if (value === null || value === undefined || value === "") return "-"
  if (field.type === "checkbox") return value ? "是" : "否"
  if (field.type === "linkRecord" && Array.isArray(value)) return relationOptions ? linkedRecordText(value, relationOptions) : `${value.length} 条关联`
  if (field.type === "lookup" && Array.isArray(value)) return value.map((item) => String(item)).join(", ") || "-"
  if (field.type === "singleSelect") return selectOptionForValue(field, value)?.label ?? String(value)
  if (field.type === "multiSelect" && Array.isArray(value)) {
    return value.map((item) => selectOptionForValue(field, item)?.label ?? String(item)).join(", ")
  }
  if (field.type === "date" && typeof value === "string") return value.slice(0, 10)
  if (field.type === "number" || field.type === "rollup" || field.type === "formula") {
    const number = Number(value)
    if (!Number.isFinite(number)) return String(value)
    const meta = semantic(field)
    if (meta.format === "currency" || meta.role === "amount") {
      return new Intl.NumberFormat("zh-CN", { style: "currency", currency: "CNY", maximumFractionDigits: 2 }).format(number)
    }
    if (meta.format === "percent") return `${number}%`
    return new Intl.NumberFormat("zh-CN", { maximumFractionDigits: 2 }).format(number)
  }
  if (Array.isArray(value)) return value.join(", ")
  return String(value)
}

export function toneForFieldValue(field: Field, value: unknown): Tone {
  if (field.type === "singleSelect") return normalizeTone(selectOptionForValue(field, value)?.color)
  if (field.type === "multiSelect" && Array.isArray(value)) return normalizeTone(selectOptionForValue(field, value[0])?.color)
  if (field.type === "checkbox") return value ? "moss" : "gray"
  if (field.type === "date" && semantic(field).role === "dueDate") {
    const days = daysFromToday(value)
    if (days === null) return "gray"
    if (days < 0) return "berry"
    if (days <= 3) return "gold"
    return "moss"
  }
  if (field.type === "number" && semantic(field).role === "amount") return "gold"
  return "gray"
}

export function toneBarClass(tone: Tone) {
  return toneStyles[tone].bar
}

export function toneSurfaceClass(tone: Tone) {
  return toneStyles[tone].surface
}

export function selectInputToneClass(field: Field, value: unknown) {
  if (value === null || value === undefined || value === "") return "text-ink/35"
  if (field.type !== "singleSelect") return "text-ink"
  return toneStyles[toneForFieldValue(field, value)].input
}

function ValueIcon({ field, value }: { field: Field; value: unknown }) {
  if (field.type === "checkbox") return value ? <Check size={12} /> : <Minus size={12} />
  if (field.type === "date" && semantic(field).role === "dueDate") return <Clock size={12} />
  if (field.type === "linkRecord") return <Link2 size={12} />
  return <span className={clsx("size-1.5 rounded-full", toneStyles[toneForFieldValue(field, value)].dot)} />
}

export function FieldValueDisplay({
  field,
  value,
  className,
  compact = false,
  emptyText = "-",
  relationOptions
}: {
  field: Field
  value: unknown
  className?: string
  compact?: boolean
  emptyText?: string
  relationOptions?: Record<string, RecordOption>
}) {
  if (value === null || value === undefined || value === "" || (Array.isArray(value) && value.length === 0)) {
    return <span className={clsx("text-ink/35", className)}>{emptyText}</span>
  }

  if (field.type === "multiSelect" && Array.isArray(value)) {
    return (
      <span className={clsx("flex min-w-0 flex-wrap gap-1", className)}>
        {value.map((item) => {
          const tone = toneForFieldValue(field, [item])
          return (
            <span
              key={String(item)}
              className={clsx(
                "inline-flex max-w-full items-center gap-1 rounded border px-1.5 font-medium",
                compact ? "h-5 text-[11px]" : "h-6 text-xs",
                toneStyles[tone].badge
              )}
            >
              <span className={clsx("size-1.5 rounded-full", toneStyles[tone].dot)} />
              <span className="truncate">{fieldValueText(field, [item])}</span>
            </span>
          )
        })}
      </span>
    )
  }

  if (field.type === "linkRecord" && Array.isArray(value)) {
    const items = value.slice(0, 3)
    return (
      <span className={clsx("flex min-w-0 flex-wrap gap-1", className)}>
        {items.map((item) => {
          const id = String(item)
          const label = relationOptions?.[id]?.label ?? `记录 ${id.slice(0, 8)}`
          return (
            <span
              key={id}
              className={clsx(
                "inline-flex max-w-full items-center gap-1 rounded border border-sky/25 bg-sky/10 px-1.5 font-medium text-sky",
                compact ? "h-5 text-[11px]" : "h-6 text-xs"
              )}
            >
              <Link2 size={12} />
              <span className="truncate">{label}</span>
            </span>
          )
        })}
        {value.length > items.length ? (
          <span className={clsx("inline-flex items-center rounded border border-line bg-paper px-1.5 text-ink/55", compact ? "h-5 text-[11px]" : "h-6 text-xs")}>
            +{value.length - items.length}
          </span>
        ) : null}
      </span>
    )
  }

  if (field.type === "lookup" && Array.isArray(value)) {
    const items = value.slice(0, 3)
    return (
      <span className={clsx("flex min-w-0 flex-wrap gap-1", className)}>
        {items.map((item, index) => (
          <span
            key={`${String(item)}-${index}`}
            className={clsx(
              "inline-flex max-w-full items-center rounded border border-line bg-paper px-1.5 font-medium text-ink/65",
              compact ? "h-5 text-[11px]" : "h-6 text-xs"
            )}
          >
            <span className="truncate">{String(item)}</span>
          </span>
        ))}
        {value.length > items.length ? (
          <span className={clsx("inline-flex items-center rounded border border-line bg-paper px-1.5 text-ink/55", compact ? "h-5 text-[11px]" : "h-6 text-xs")}>
            +{value.length - items.length}
          </span>
        ) : null}
      </span>
    )
  }

  if (field.type === "singleSelect" || field.type === "checkbox" || field.type === "date" || field.type === "number" || field.type === "rollup" || field.type === "formula") {
    const tone = toneForFieldValue(field, value)
    return (
      <span
        className={clsx(
          "inline-flex max-w-full items-center gap-1.5 rounded border font-medium",
          compact ? "h-5 px-1.5 text-[11px]" : "h-6 px-2 text-xs",
          toneStyles[tone].badge,
          className
        )}
      >
        <ValueIcon field={field} value={value} />
        <span className="truncate">{fieldValueText(field, value)}</span>
      </span>
    )
  }

  return <span className={clsx("truncate text-ink/75", className)}>{fieldValueText(field, value)}</span>
}
