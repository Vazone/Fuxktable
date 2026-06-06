import type { Field, DataRecord } from "@prisma/client"

export interface ViewConfig {
  filters?: {
    operator?: "and" | "or"
    conditions?: Array<{
      fieldId: string
      operator: string
      value?: unknown
    }>
  }
  sorts?: Array<{ fieldId: string; direction: "asc" | "desc" }>
  hiddenFieldIds?: string[]
  fieldOrder?: string[]
  fieldWidths?: Record<string, number>
  rowHeight?: "compact" | "medium" | "tall"
  kanban?: {
    groupFieldId?: string
    titleFieldId?: string
  }
  calendar?: {
    dateFieldId?: string
    titleFieldId?: string
  }
  form?: {
    description?: string
    submitLabel?: string
  }
  gantt?: {
    startFieldId?: string
    endFieldId?: string
    titleFieldId?: string
    groupFieldId?: string
  }
  dashboard?: {
    groupFieldId?: string
    metricFieldId?: string
    dateFieldId?: string
  }
}

type RecordWithValues = Omit<DataRecord, "values"> & { values: Record<string, unknown> }
type FieldLike = Pick<Field, "id" | "name" | "type" | "config" | "sortOrder" | "deletedAt">

function isEmpty(value: unknown) {
  return value === null || value === undefined || value === "" || (Array.isArray(value) && value.length === 0)
}

function comparable(value: unknown) {
  if (typeof value === "number") return value
  if (typeof value === "boolean") return value ? 1 : 0
  if (typeof value === "string") {
    const date = Date.parse(value)
    return Number.isNaN(date) ? value.toLocaleLowerCase() : date
  }
  return ""
}

function matches(value: unknown, operator: string, expected: unknown): boolean {
  switch (operator) {
    case "equals":
      return JSON.stringify(value) === JSON.stringify(expected)
    case "notEquals":
      return JSON.stringify(value) !== JSON.stringify(expected)
    case "contains":
      if (Array.isArray(value)) return Array.isArray(expected) ? expected.every((item) => value.includes(item)) : value.includes(expected)
      return String(value ?? "").toLocaleLowerCase().includes(String(expected ?? "").toLocaleLowerCase())
    case "notContains":
      return !matches(value, "contains", expected)
    case "isEmpty":
      return isEmpty(value)
    case "isNotEmpty":
      return !isEmpty(value)
    case "greaterThan":
    case "after":
      return comparable(value) > comparable(expected)
    case "lessThan":
    case "before":
      return comparable(value) < comparable(expected)
    case "between":
      if (!Array.isArray(expected) || expected.length !== 2) return false
      return comparable(value) >= comparable(expected[0]) && comparable(value) <= comparable(expected[1])
    default:
      return true
  }
}

export function applyFilters(records: RecordWithValues[], config: ViewConfig) {
  const conditions = config.filters?.conditions ?? []
  if (conditions.length === 0) return records
  const operator = config.filters?.operator ?? "and"
  return records.filter((record) => {
    const results = conditions.map((condition) => matches(record.values[condition.fieldId], condition.operator, condition.value))
    return operator === "and" ? results.every(Boolean) : results.some(Boolean)
  })
}

export function applySorts(records: RecordWithValues[], config: ViewConfig) {
  const sorts = config.sorts ?? []
  if (sorts.length === 0) return records
  return [...records].sort((a, b) => {
    for (const sort of sorts) {
      const left = comparable(a.values[sort.fieldId])
      const right = comparable(b.values[sort.fieldId])
      if (left === right) continue
      const result = left > right ? 1 : -1
      return sort.direction === "asc" ? result : -result
    }
    return a.createdAt.getTime() - b.createdAt.getTime()
  })
}

export function applyViewQuery(records: RecordWithValues[], config: ViewConfig) {
  return applySorts(applyFilters(records, config), config)
}

export function orderFields<T extends FieldLike>(fields: T[], config: ViewConfig): T[] {
  const hidden = new Set(config.hiddenFieldIds ?? [])
  const order = new Map((config.fieldOrder ?? []).map((fieldId, index) => [fieldId, index]))
  return fields
    .filter((field) => !field.deletedAt && !hidden.has(field.id))
    .sort((a, b) => {
      const orderA = order.get(a.id) ?? Number.MAX_SAFE_INTEGER
      const orderB = order.get(b.id) ?? Number.MAX_SAFE_INTEGER
      if (orderA !== orderB) return orderA - orderB
      return a.sortOrder - b.sortOrder
    })
}
