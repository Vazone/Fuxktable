import { describe, expect, it } from "vitest"
import { fieldDependenciesForDelete } from "@/server/modules/fields/field-dependencies"

function field(overrides: Record<string, unknown>) {
  return {
    id: "field_1",
    tableId: "table_1",
    name: "字段",
    type: "text",
    config: {},
    ...overrides
  }
}

describe("field dependency detection", () => {
  it("blocks deleting a relation field used by lookup and rollup fields", () => {
    const relation = field({ id: "rel", name: "关联订单", type: "linkRecord" })
    const lookup = field({ id: "lookup", name: "订单名称", type: "lookup", config: { relationFieldId: "rel", lookupFieldId: "title" } })
    const rollup = field({ id: "rollup", name: "订单金额", type: "rollup", config: { relationFieldId: "rel", rollupFieldId: "amount" } })

    expect(fieldDependenciesForDelete(relation, [relation, lookup, rollup])).toEqual([
      { fieldId: "lookup", fieldName: "订单名称", fieldType: "lookup", reason: "lookupRelation" },
      { fieldId: "rollup", fieldName: "订单金额", fieldType: "rollup", reason: "rollupRelation" }
    ])
  })

  it("blocks deleting a target field used by lookup or rollup fields in the same base", () => {
    const amount = field({ id: "amount", tableId: "orders", name: "金额", type: "number" })
    const lookup = field({ id: "lookup", name: "订单金额文本", type: "lookup", config: { relationFieldId: "rel", lookupFieldId: "amount" } })
    const rollup = field({ id: "rollup", name: "订单金额合计", type: "rollup", config: { relationFieldId: "rel", rollupFieldId: "amount" } })

    expect(fieldDependenciesForDelete(amount, [amount, lookup, rollup])).toEqual([
      { fieldId: "lookup", fieldName: "订单金额文本", fieldType: "lookup", reason: "lookupTarget" },
      { fieldId: "rollup", fieldName: "订单金额合计", fieldType: "rollup", reason: "rollupTarget" }
    ])
  })

  it("blocks deleting fields referenced by formula name or id", () => {
    const quantity = field({ id: "quantity", name: "数量", type: "number" })
    const price = field({ id: "price", name: "单价", type: "number" })
    const total = field({ id: "total", name: "总价", type: "formula", config: { formulaExpression: "ROUND({数量} * {price}, 2)" } })

    expect(fieldDependenciesForDelete(quantity, [quantity, price, total])).toEqual([
      { fieldId: "total", fieldName: "总价", fieldType: "formula", reason: "formulaReference" }
    ])
    expect(fieldDependenciesForDelete(price, [quantity, price, total])).toEqual([
      { fieldId: "total", fieldName: "总价", fieldType: "formula", reason: "formulaReference" }
    ])
  })

  it("does not treat formulas in other tables as dependencies", () => {
    const quantity = field({ id: "quantity", tableId: "orders", name: "数量", type: "number" })
    const total = field({ id: "total", tableId: "invoices", name: "总价", type: "formula", config: { formulaExpression: "{数量} * 2" } })

    expect(fieldDependenciesForDelete(quantity, [quantity, total])).toEqual([])
  })
})
