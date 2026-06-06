import { describe, expect, it } from "vitest"
import { appendAutomationRule, removeAutomationRule, replaceAutomationRule } from "@/components/grid/use-grid-automation-actions"
import type { AutomationRule } from "@/lib/types"

function rule(overrides: Partial<AutomationRule>): AutomationRule {
  return {
    id: "rule_1",
    tableId: "table_1",
    name: "规则",
    trigger: "record.created",
    conditions: { operator: "and", conditions: [] },
    actions: [{ type: "addComment", body: "提醒" }],
    enabled: true,
    createdAt: "2026-06-02T00:00:00.000Z",
    updatedAt: "2026-06-02T00:00:00.000Z",
    ...overrides
  }
}

describe("grid automation actions", () => {
  it("appends newly created automation rules", () => {
    expect(appendAutomationRule([rule({ id: "rule_1" })], rule({ id: "rule_2" })).map((item) => item.id)).toEqual(["rule_1", "rule_2"])
  })

  it("replaces toggled automation rules without changing order", () => {
    const rules = [rule({ id: "rule_1", enabled: true }), rule({ id: "rule_2", enabled: true })]
    expect(replaceAutomationRule(rules, rule({ id: "rule_1", enabled: false }))).toEqual([
      rule({ id: "rule_1", enabled: false }),
      rule({ id: "rule_2", enabled: true })
    ])
  })

  it("removes deleted automation rules by id", () => {
    const rules = [rule({ id: "rule_1" }), rule({ id: "rule_2" })]
    expect(removeAutomationRule(rules, "rule_1").map((item) => item.id)).toEqual(["rule_2"])
  })
})
