import { z } from "zod"
import { recordFilterRuleSchema } from "@/server/modules/records/record-filter-rule"
import { recordScopeSchema, type RecordScope } from "@/server/modules/records/record-scope"

export const recordRuleRoles = ["viewer", "editor", "manager"] as const
export type RecordRuleRole = (typeof recordRuleRoles)[number]

export const recordRoleRuleSchema = z.object({
  recordScope: recordScopeSchema,
  recordOwnerFieldId: z.string().min(1).nullable().optional(),
  recordRule: recordFilterRuleSchema.nullable().optional()
})

export const recordRoleRulesSchema = z
  .object({
    viewer: recordRoleRuleSchema.nullable().optional(),
    editor: recordRoleRuleSchema.nullable().optional(),
    manager: recordRoleRuleSchema.nullable().optional()
  })
  .strict()
  .nullable()

export type RecordRoleRule = z.infer<typeof recordRoleRuleSchema>
export type RecordRoleRules = Partial<Record<RecordRuleRole, RecordRoleRule>>
type TableRecordRuleLike = {
  recordScope: string
  recordOwnerFieldId: string | null
  recordRule: unknown
  recordRoleRules?: unknown
}

export function normalizeRecordRoleRules(input: unknown): RecordRoleRules {
  const parsed = recordRoleRulesSchema.safeParse(input ?? {})
  if (!parsed.success || !parsed.data) return {}
  return Object.fromEntries(
    recordRuleRoles.flatMap((role) => {
      const rule = parsed.data?.[role]
      if (!rule) return []
      const normalized = normalizeRecordRule(rule)
      return [[role, normalized]]
    })
  ) as RecordRoleRules
}

export function normalizeRecordRoleRulesForStorage(input: unknown) {
  return normalizeRecordRoleRules(input)
}

export function normalizeRecordRule(rule: RecordRoleRule): RecordRoleRule {
  return {
    recordScope: rule.recordScope,
    recordOwnerFieldId: rule.recordScope === "ownerField" ? rule.recordOwnerFieldId ?? null : null,
    recordRule: rule.recordScope === "filter" ? recordFilterRuleSchema.parse(rule.recordRule ?? { operator: "and", conditions: [] }) : null
  }
}

export function recordRuleForRole(table: TableRecordRuleLike, role: RecordRuleRole | null) {
  const roleRule = role ? normalizeRecordRoleRules(table.recordRoleRules)[role] : null
  if (roleRule && role !== "manager") return roleRule
  return {
    recordScope: table.recordScope as RecordScope,
    recordOwnerFieldId: table.recordOwnerFieldId,
    recordRule: table.recordRule
  }
}
