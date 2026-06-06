export interface RecordTitleField {
  id: string
  name: string
  type: string
  config?: unknown
  isPrimary?: boolean
  sortOrder?: number
}

export interface RecordTitleRecord {
  id: string
  values: unknown
}

export interface RecordOption {
  id: string
  label: string
  subtitle?: string
}

function asValues(value: unknown): Record<string, unknown> {
  if (value && typeof value === "object" && !Array.isArray(value)) return value as Record<string, unknown>
  return {}
}

function selectOptionLabel(field: RecordTitleField, value: string) {
  const config = field.config
  if (!config || typeof config !== "object" || Array.isArray(config)) return undefined
  const options = (config as { options?: Array<{ id: string; label: string }> }).options
  return options?.find((option) => option.id === value)?.label
}

export function plainFieldValueText(field: RecordTitleField, value: unknown) {
  if (value === null || value === undefined || value === "") return ""
  if (field.type === "checkbox") return value ? "是" : "否"
  if (field.type === "singleSelect" && typeof value === "string") return selectOptionLabel(field, value) ?? value
  if (field.type === "multiSelect" && Array.isArray(value)) {
    return value.map((item) => (typeof item === "string" ? selectOptionLabel(field, item) ?? item : String(item))).filter(Boolean).join(", ")
  }
  if (field.type === "date" && typeof value === "string") return value.slice(0, 10)
  if (Array.isArray(value)) return value.map((item) => String(item)).filter(Boolean).join(", ")
  if (typeof value === "object") return JSON.stringify(value)
  return String(value)
}

export function recordTitle(record: RecordTitleRecord, fields: RecordTitleField[]) {
  const values = asValues(record.values)
  const sortedFields = [...fields].sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0))
  const primary = sortedFields.find((field) => field.isPrimary) ?? sortedFields[0]
  const primaryTitle = primary ? plainFieldValueText(primary, values[primary.id]).trim() : ""
  if (primaryTitle) return primaryTitle

  for (const field of sortedFields) {
    const text = plainFieldValueText(field, values[field.id]).trim()
    if (text) return text
  }
  return `未命名记录 ${record.id.slice(0, 8)}`
}

export function recordSubtitle(record: RecordTitleRecord, fields: RecordTitleField[]) {
  const values = asValues(record.values)
  return [...fields]
    .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0))
    .filter((field) => !field.isPrimary)
    .map((field) => {
      const text = plainFieldValueText(field, values[field.id]).trim()
      return text ? `${field.name}: ${text}` : ""
    })
    .filter(Boolean)
    .slice(0, 2)
    .join(" · ")
}

export function recordOption(record: RecordTitleRecord, fields: RecordTitleField[]): RecordOption {
  const subtitle = recordSubtitle(record, fields)
  return {
    id: record.id,
    label: recordTitle(record, fields),
    ...(subtitle ? { subtitle } : {})
  }
}
