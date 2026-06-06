import type { Prisma } from "@prisma/client"

export const valueTypes = ["string", "number", "boolean", "date", "enum", "multiEnum", "userRef", "fileRef", "recordRef", "json"] as const
export const dataFormats = [
  "plainText",
  "longText",
  "integer",
  "decimal",
  "currency",
  "percent",
  "date",
  "datetime",
  "checkbox",
  "badge",
  "email",
  "phone",
  "url"
] as const
export const businessRoles = [
  "identity",
  "description",
  "status",
  "approvalState",
  "salesStage",
  "priority",
  "amount",
  "quantity",
  "owner",
  "customer",
  "supplier",
  "project",
  "dueDate",
  "startDate",
  "completed",
  "category",
  "note",
  "attachment",
  "relation"
] as const

export type ValueType = (typeof valueTypes)[number]
export type DataFormat = (typeof dataFormats)[number]
export type BusinessRole = (typeof businessRoles)[number]

export interface FieldSemanticConfig {
  valueType: ValueType
  format: DataFormat
  role?: BusinessRole
  stateModel?: {
    id: string
    label: string
    terminalStates?: string[]
    transitions?: Record<string, string[]>
  }
  validation?: {
    min?: number
    max?: number
    pattern?: string
  }
}

export const stateModels = [
  {
    id: "taskStatus",
    label: "任务状态",
    options: [
      { id: "todo", label: "待处理", color: "gray" },
      { id: "doing", label: "进行中", color: "sky" },
      { id: "done", label: "已完成", color: "moss" },
      { id: "blocked", label: "受阻", color: "berry" }
    ],
    terminalStates: ["done"],
    transitions: {
      todo: ["doing", "blocked", "done"],
      doing: ["blocked", "done"],
      blocked: ["todo", "doing"],
      done: ["todo"]
    }
  },
  {
    id: "approvalState",
    label: "审批状态",
    options: [
      { id: "draft", label: "草稿", color: "gray" },
      { id: "review", label: "审批中", color: "sky" },
      { id: "approved", label: "已通过", color: "moss" },
      { id: "rejected", label: "已驳回", color: "berry" }
    ],
    terminalStates: ["approved", "rejected"],
    transitions: {
      draft: ["review"],
      review: ["approved", "rejected"],
      rejected: ["draft"],
      approved: []
    }
  },
  {
    id: "salesStage",
    label: "销售阶段",
    options: [
      { id: "lead", label: "线索", color: "gray" },
      { id: "contacted", label: "已接触", color: "sky" },
      { id: "proposal", label: "方案中", color: "gold" },
      { id: "won", label: "已成交", color: "moss" },
      { id: "lost", label: "已流失", color: "berry" }
    ],
    terminalStates: ["won", "lost"],
    transitions: {
      lead: ["contacted", "lost"],
      contacted: ["proposal", "lost"],
      proposal: ["won", "lost"],
      won: [],
      lost: ["lead"]
    }
  }
] as const

export function listFieldSemantics() {
  return {
    valueTypes,
    dataFormats,
    businessRoles,
    stateModels
  }
}

export function stateModelSemantic(modelId: string, role: BusinessRole): FieldSemanticConfig | undefined {
  const model = stateModels.find((item) => item.id === modelId)
  if (!model) return undefined
  return {
    valueType: "enum",
    format: "badge",
    role,
    stateModel: {
      id: model.id,
      label: model.label,
      terminalStates: [...model.terminalStates],
      transitions: Object.fromEntries(Object.entries(model.transitions).map(([key, value]) => [key, [...value]]))
    }
  }
}

export function inferFieldSemantic(name: string, type: string, config?: unknown): FieldSemanticConfig {
  const lowerName = name.toLocaleLowerCase()
  if (type === "singleSelect") {
    if (name.includes("审批")) return stateModelSemantic("approvalState", "approvalState") ?? { valueType: "enum", format: "badge", role: "status" }
    if (name.includes("阶段") || name.includes("客户阶段")) return stateModelSemantic("salesStage", "salesStage") ?? { valueType: "enum", format: "badge", role: "status" }
    if (name.includes("状态")) return stateModelSemantic("taskStatus", "status") ?? { valueType: "enum", format: "badge", role: "status" }
    if (name.includes("优先级")) return { valueType: "enum", format: "badge", role: "priority" }
    if (name.includes("分类") || name.includes("类型")) return { valueType: "enum", format: "badge", role: "category" }
    return { valueType: "enum", format: "badge", role: "category" }
  }
  if (type === "multiSelect") return { valueType: "multiEnum", format: "badge", role: "category" }
  if (type === "number") {
    if (name.includes("金额") || name.includes("预算") || name.includes("价格")) return { valueType: "number", format: "currency", role: "amount" }
    if (name.includes("数量") || name.includes("库存")) return { valueType: "number", format: "decimal", role: "quantity" }
    return { valueType: "number", format: "decimal" }
  }
  if (type === "date") {
    if (name.includes("开始")) return { valueType: "date", format: "date", role: "startDate" }
    if (name.includes("截止") || name.includes("到期") || name.includes("预计") || name.includes("下次")) return { valueType: "date", format: "date", role: "dueDate" }
    return { valueType: "date", format: "date" }
  }
  if (type === "checkbox") {
    if (name.includes("完成") || name.includes("确认")) return { valueType: "boolean", format: "checkbox", role: "completed" }
    return { valueType: "boolean", format: "checkbox" }
  }
  if (type === "linkRecord") return { valueType: "recordRef", format: "plainText", role: "relation" }
  if (type === "lookup") return { valueType: "json", format: "plainText", role: "relation" }
  if (type === "rollup") return { valueType: "number", format: "decimal", role: "relation" }
  if (type === "formula") return { valueType: "number", format: "decimal" }
  if (type === "attachment") return { valueType: "fileRef", format: "plainText", role: "attachment" }
  if (type === "longText") return { valueType: "string", format: "longText", role: "note" }
  if (lowerName.includes("email") || name.includes("邮箱")) return { valueType: "string", format: "email" }
  if (name.includes("电话") || name.includes("手机")) return { valueType: "string", format: "phone" }
  if (name.includes("客户")) return { valueType: "string", format: "plainText", role: "customer" }
  if (name.includes("项目")) return { valueType: "string", format: "plainText", role: "project" }
  if (name.includes("负责人") || name.includes("经办人") || name.includes("申请人")) return { valueType: "string", format: "plainText", role: "owner" }
  if (config && typeof config === "object" && "semantic" in config) return (config as { semantic: FieldSemanticConfig }).semantic
  return { valueType: "string", format: "plainText", role: "identity" }
}

export function withInferredSemantic(name: string, type: string, config?: Prisma.InputJsonObject): Prisma.InputJsonObject {
  const semantic = config?.semantic ?? inferFieldSemantic(name, type, config)
  return {
    ...(config ?? {}),
    semantic: semantic as unknown as Prisma.InputJsonValue
  }
}
