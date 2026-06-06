import { describe, expect, it } from "vitest"
import { fieldValueText, toneForFieldValue } from "@/components/grid/field-value-display"
import type { Field } from "@/lib/types"

function field(overrides: Partial<Field>): Field {
  return {
    id: "field_1",
    tableId: "table_1",
    name: "字段",
    type: "text",
    config: {},
    isPrimary: false,
    isRequired: false,
    sortOrder: 1000,
    ...overrides
  }
}

describe("field value display helpers", () => {
  it("formats select labels and uses option tone", () => {
    const status = field({
      type: "singleSelect",
      config: {
        options: [
          { id: "todo", label: "待处理", color: "gray" },
          { id: "done", label: "已完成", color: "moss" }
        ]
      }
    })

    expect(fieldValueText(status, "done")).toBe("已完成")
    expect(toneForFieldValue(status, "done")).toBe("moss")
  })

  it("formats amount fields as CNY currency", () => {
    const amount = field({
      type: "number",
      config: {
        semantic: {
          valueType: "number",
          format: "currency",
          role: "amount"
        }
      }
    })

    expect(fieldValueText(amount, 12000)).toContain("12,000")
    expect(toneForFieldValue(amount, 12000)).toBe("gold")
  })

  it("summarizes linked record values", () => {
    const relation = field({
      type: "linkRecord",
      config: {
        linkedTableId: "tbl_customer"
      }
    })

    expect(fieldValueText(relation, ["rec_1", "rec_2"])).toBe("2 条关联")
    expect(fieldValueText(relation, ["rec_1"], { rec_1: { id: "rec_1", label: "辰星科技" } })).toBe("辰星科技")
    expect(toneForFieldValue(relation, ["rec_1"])).toBe("gray")
  })

  it("formats lookup values as readable joined text", () => {
    const lookup = field({
      type: "lookup",
      config: {
        relationFieldId: "rel_customer",
        lookupFieldId: "customer_name"
      }
    })

    expect(fieldValueText(lookup, ["辰星科技", "华东制造集团"])).toBe("辰星科技, 华东制造集团")
  })

  it("formats rollup numeric values", () => {
    const rollup = field({
      type: "rollup",
      config: {
        relationFieldId: "rel_orders",
        rollupFieldId: "amount",
        rollupFunction: "sum"
      }
    })

    expect(fieldValueText(rollup, 12000)).toContain("12,000")
  })

  it("colors overdue due dates as risk and future due dates as healthy", () => {
    const dueDate = field({
      type: "date",
      config: {
        semantic: {
          valueType: "date",
          format: "date",
          role: "dueDate"
        }
      }
    })

    expect(toneForFieldValue(dueDate, "2000-01-01")).toBe("berry")
    expect(toneForFieldValue(dueDate, "2999-01-01")).toBe("moss")
  })
})
