import { Prisma } from "@prisma/client"
import { z } from "zod"
import { filterConditionSchema } from "@/server/common/schemas"

export type RecordFilterCondition = z.infer<typeof filterConditionSchema>
export type RecordFilterNode = RecordFilterCondition | RecordFilterRule
export type RecordFilterRule = {
  operator: "and" | "or"
  conditions: RecordFilterNode[]
}

const maxRecordFilterDepth = 3
const maxRecordFilterConditions = 20
const maxRecordFilterGroups = 8

const baseRecordFilterRuleSchema: z.ZodType<RecordFilterRule> = z.lazy(
  () =>
    z.object({
      operator: z.enum(["and", "or"]).default("and"),
      conditions: z.array(z.union([filterConditionSchema, baseRecordFilterRuleSchema])).default([])
    }) as z.ZodType<RecordFilterRule>
)

export const recordFilterRuleSchema = baseRecordFilterRuleSchema.superRefine((rule, context) => {
  const stats = recordFilterRuleStats(rule)
  if (stats.depth > maxRecordFilterDepth) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      message: `recordRule nesting depth cannot exceed ${maxRecordFilterDepth}`
    })
  }
  if (stats.conditions > maxRecordFilterConditions) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      message: `recordRule cannot contain more than ${maxRecordFilterConditions} conditions`
    })
  }
  if (stats.groups > maxRecordFilterGroups) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      message: `recordRule cannot contain more than ${maxRecordFilterGroups} groups`
    })
  }
})

export function isRecordFilterCondition(node: RecordFilterNode): node is RecordFilterCondition {
  return "fieldId" in node
}

export function flattenRecordFilterConditions(rule: RecordFilterRule): RecordFilterCondition[] {
  return rule.conditions.flatMap((node) => (isRecordFilterCondition(node) ? [node] : flattenRecordFilterConditions(node)))
}

export function recordFilterRuleStats(rule: RecordFilterRule, depth = 1): { depth: number; groups: number; conditions: number } {
  return rule.conditions.reduce(
    (stats, node) => {
      if (isRecordFilterCondition(node)) {
        return { ...stats, conditions: stats.conditions + 1 }
      }
      const child = recordFilterRuleStats(node, depth + 1)
      return {
        depth: Math.max(stats.depth, child.depth),
        groups: stats.groups + child.groups,
        conditions: stats.conditions + child.conditions
      }
    },
    { depth, groups: 1, conditions: 0 }
  )
}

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

function matchesCondition(value: unknown, operator: string, expected: unknown): boolean {
  switch (operator) {
    case "equals":
      return JSON.stringify(value) === JSON.stringify(expected)
    case "notEquals":
      return JSON.stringify(value) !== JSON.stringify(expected)
    case "contains":
      if (Array.isArray(value)) return Array.isArray(expected) ? expected.every((item) => value.includes(item)) : value.includes(expected)
      return String(value ?? "").toLocaleLowerCase().includes(String(expected ?? "").toLocaleLowerCase())
    case "notContains":
      return !matchesCondition(value, "contains", expected)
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
      return Array.isArray(expected) && expected.length === 2 && comparable(value) >= comparable(expected[0]) && comparable(value) <= comparable(expected[1])
    default:
      return false
  }
}

function matchesNode(node: RecordFilterNode, values: Record<string, unknown>): boolean {
  if (isRecordFilterCondition(node)) return matchesCondition(values[node.fieldId], node.operator, node.value)
  if (node.conditions.length === 0) return false
  const results = node.conditions.map((condition) => matchesNode(condition, values))
  return node.operator === "or" ? results.some(Boolean) : results.every(Boolean)
}

export function recordMatchesFilterRule(recordRule: unknown, values: Record<string, unknown>) {
  const parsed = recordFilterRuleSchema.safeParse(recordRule)
  if (!parsed.success || flattenRecordFilterConditions(parsed.data).length === 0) return false
  return matchesNode(parsed.data, values)
}

function jsonValue(value: unknown): Prisma.InputJsonValue {
  return value as Prisma.InputJsonValue
}

function conditionWhere(condition: RecordFilterCondition): Prisma.DataRecordWhereInput {
  const path = [condition.fieldId]
  const base = (filter: Record<string, unknown>) => ({ values: { path, ...filter } }) as Prisma.DataRecordWhereInput
  if (condition.operator === "equals") return base({ equals: jsonValue(condition.value) })
  if (condition.operator === "notEquals") return { NOT: base({ equals: jsonValue(condition.value) }) }
  if (condition.operator === "contains") {
    if (Array.isArray(condition.value)) return base({ array_contains: jsonValue(condition.value) })
    return base({ string_contains: String(condition.value ?? "") })
  }
  if (condition.operator === "notContains") return { NOT: conditionWhere({ ...condition, operator: "contains" }) }
  if (condition.operator === "isEmpty") return { OR: [base({ equals: Prisma.JsonNull }), base({ equals: "" }), base({ equals: [] })] }
  if (condition.operator === "isNotEmpty") return { NOT: conditionWhere({ ...condition, operator: "isEmpty" }) }
  if (condition.operator === "greaterThan" || condition.operator === "after") return base({ gt: jsonValue(condition.value) })
  if (condition.operator === "lessThan" || condition.operator === "before") return base({ lt: jsonValue(condition.value) })
  if (condition.operator === "between" && Array.isArray(condition.value) && condition.value.length === 2) {
    return { AND: [base({ gte: jsonValue(condition.value[0]) }), base({ lte: jsonValue(condition.value[1]) })] }
  }
  return { id: "__unsupported_record_filter_condition__" }
}

function nodeWhere(node: RecordFilterNode): Prisma.DataRecordWhereInput {
  if (isRecordFilterCondition(node)) return conditionWhere(node)
  if (node.conditions.length === 0) return { id: "__empty_record_filter_group__" }
  const items = node.conditions.map(nodeWhere)
  return node.operator === "or" ? { OR: items } : { AND: items }
}

export function recordFilterRuleWhere(recordRule: unknown): Prisma.DataRecordWhereInput {
  const parsed = recordFilterRuleSchema.safeParse(recordRule)
  if (!parsed.success || flattenRecordFilterConditions(parsed.data).length === 0) return { id: "__no_record_filter_conditions__" }
  return nodeWhere(parsed.data)
}
