import type { Field, ViewConfig } from "@/lib/types"

export const fieldTypes = [
  { value: "text", label: "文本" },
  { value: "longText", label: "长文本" },
  { value: "number", label: "数字" },
  { value: "singleSelect", label: "单选" },
  { value: "multiSelect", label: "多选" },
  { value: "date", label: "日期" },
  { value: "checkbox", label: "复选框" },
  { value: "user", label: "人员" },
  { value: "attachment", label: "附件" },
  { value: "linkRecord", label: "关联" },
  { value: "lookup", label: "查找" },
  { value: "rollup", label: "汇总" },
  { value: "formula", label: "公式" }
]

export const typeLabels: Record<string, string> = {
  text: "文本",
  longText: "长文本",
  number: "数字",
  singleSelect: "单选",
  multiSelect: "多选",
  date: "日期",
  checkbox: "复选",
  user: "人员",
  attachment: "附件",
  linkRecord: "关联",
  lookup: "查找",
  rollup: "汇总",
  formula: "公式"
}

export const semanticRoleLabels: Record<string, string> = {
  identity: "标识",
  status: "状态",
  salesStage: "销售阶段",
  approvalState: "审批状态",
  completed: "完成状态",
  startDate: "开始日期",
  dueDate: "截止日期",
  amount: "金额",
  owner: "负责人",
  assignee: "经办人",
  email: "邮箱",
  phone: "电话"
}

export function semantic(field: Field) {
  const value = field.config?.semantic
  return value && typeof value === "object" ? (value as { valueType?: string; format?: string; role?: string }) : {}
}

export function semanticRoleLabel(role: string | null | undefined) {
  if (!role) return ""
  return semanticRoleLabels[role] ?? role
}

export function fieldMetaLabel(field: Field) {
  return semanticRoleLabel(semantic(field).role) || typeLabels[field.type] || field.type
}

export function fieldWidth(field: Field, config: ViewConfig) {
  return config.fieldWidths?.[field.id] ?? (field.type === "checkbox" ? 120 : field.type === "linkRecord" || field.type === "lookup" || field.type === "rollup" || field.type === "formula" ? 220 : field.isPrimary ? 280 : 170)
}

export function defaultKanbanGroupField(fields: Field[]) {
  return (
    fields.find((field) => field.type === "singleSelect") ??
    fields.find((field) => field.type === "checkbox") ??
    fields.find((field) => !field.isPrimary && field.type !== "lookup" && field.type !== "rollup" && field.type !== "formula" && field.type !== "attachment" && field.type !== "linkRecord")
  )
}

export function visibleFields(fields: Field[], config: ViewConfig) {
  const hidden = new Set(config.hiddenFieldIds ?? [])
  const order = new Map((config.fieldOrder ?? []).map((fieldId, index) => [fieldId, index]))
  return [...fields]
    .filter((field) => !hidden.has(field.id))
    .sort((a, b) => {
      const oa = order.get(a.id) ?? Number.MAX_SAFE_INTEGER
      const ob = order.get(b.id) ?? Number.MAX_SAFE_INTEGER
      if (oa !== ob) return oa - ob
      return a.sortOrder - b.sortOrder
    })
}

export function defaultDateField(fields: Field[]) {
  return (
    fields.find((field) => field.type === "date" && semantic(field).role === "dueDate") ??
    fields.find((field) => field.type === "date" && semantic(field).role === "startDate") ??
    fields.find((field) => field.type === "date")
  )
}

export function defaultEndDateField(fields: Field[]) {
  return fields.find((field) => field.type === "date" && semantic(field).role === "dueDate") ?? defaultDateField(fields)
}

export function defaultStartDateField(fields: Field[]) {
  return fields.find((field) => field.type === "date" && semantic(field).role === "startDate") ?? defaultDateField(fields)
}

export function inputValue(value: unknown) {
  if (value === null || value === undefined) return ""
  if (typeof value === "boolean") return value ? "true" : "false"
  if (Array.isArray(value)) return value.join(",")
  return String(value)
}

export function normalizeValue(field: Field, raw: string | boolean | string[]) {
  if (field.type === "checkbox") {
    if (raw === true) return true
    const value = String(raw).trim().toLowerCase()
    return value === "true" || value === "1" || value === "yes" || value === "y" || value === "是"
  }
  if (field.type === "number") return raw === "" ? null : Number(raw)
  if (field.type === "lookup" || field.type === "rollup" || field.type === "formula") return null
  if (field.type === "multiSelect") return Array.isArray(raw) ? raw : String(raw).split(",").map((item) => item.trim()).filter(Boolean)
  if (field.type === "user" || field.type === "attachment" || field.type === "linkRecord") return Array.isArray(raw) ? raw : String(raw).split(",").map((item) => item.trim()).filter(Boolean)
  return raw === "" ? null : raw
}
