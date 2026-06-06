import type { Field } from "@prisma/client"
import type { ViewConfig } from "@/server/modules/views/view-query"

export type ViewFieldLike = Pick<Field, "id" | "type" | "config">
type FilterCondition = NonNullable<NonNullable<ViewConfig["filters"]>["conditions"]>[number]

const valueLessOperators = new Set(["isEmpty", "isNotEmpty"])

function optionValue(field: ViewFieldLike, value: unknown) {
  if (typeof value !== "string") return value
  const config = field.config as { options?: Array<{ id: string; label: string }> }
  const match = (config.options ?? []).find((option) => option.id === value || option.label === value)
  return match?.id ?? value
}

function normalizeBoolean(value: unknown) {
  if (typeof value === "boolean") return value
  if (typeof value === "number") return value !== 0
  if (typeof value === "string") {
    const lower = value.trim().toLocaleLowerCase()
    if (["true", "1", "yes", "on", "是", "已完成"].includes(lower)) return true
    if (["false", "0", "no", "off", "否", "未完成"].includes(lower)) return false
  }
  return value
}

function normalizeDate(value: unknown) {
  if (value instanceof Date) return value.toISOString().slice(0, 10)
  if (typeof value !== "string") return value
  if (value.trim() === "") return null
  const parsed = Date.parse(value)
  return Number.isNaN(parsed) ? value : value.slice(0, 10)
}

function normalizeScalarValue(field: ViewFieldLike, value: unknown) {
  if (value === "") return null

  switch (field.type) {
    case "number": {
      const numberValue = typeof value === "number" ? value : Number(value)
      return Number.isFinite(numberValue) ? numberValue : value
    }
    case "date":
      return normalizeDate(value)
    case "checkbox":
      return normalizeBoolean(value)
    case "singleSelect":
      return optionValue(field, value)
    case "multiSelect":
      if (Array.isArray(value)) return value.map((item) => optionValue(field, item))
      if (typeof value === "string") return value.split(",").map((item) => optionValue(field, item.trim()))
      return value
    default:
      return value
  }
}

function normalizeCondition(field: ViewFieldLike, condition: FilterCondition): FilterCondition {
  if (valueLessOperators.has(condition.operator)) {
    return { ...condition, value: undefined }
  }
  if (condition.operator === "between" && Array.isArray(condition.value)) {
    return { ...condition, value: condition.value.map((value) => normalizeScalarValue(field, value)) }
  }
  return { ...condition, value: normalizeScalarValue(field, condition.value) }
}

export function normalizeViewConfigForFields(config: ViewConfig, fields: ViewFieldLike[]): ViewConfig {
  const fieldById = new Map(fields.map((field) => [field.id, field]))
  const conditions = config.filters?.conditions
    ?.map((condition) => {
      const field = fieldById.get(condition.fieldId)
      return field ? normalizeCondition(field, condition) : null
    })
    .filter((condition): condition is FilterCondition => Boolean(condition))

  if (!config.filters) return config

  return {
    ...config,
    filters: {
      ...config.filters,
      conditions: conditions ?? []
    }
  }
}
