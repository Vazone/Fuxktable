import { describe, expect, it } from "vitest"
import { applyComputedValues, applyLookupValues, lookupFieldDependencies } from "@/server/modules/records/computed-values"

function field(overrides: Record<string, unknown>) {
  return {
    id: "field_1",
    tableId: "table_1",
    name: "字段",
    type: "text",
    config: {},
    isPrimary: false,
    isRequired: false,
    sortOrder: 1000,
    createdById: "user_1",
    createdAt: new Date(),
    updatedAt: new Date(),
    deletedAt: null,
    ...overrides
  }
}

function record(id: string, tableId: string, values: Record<string, unknown>) {
  return {
    id,
    tableId,
    values,
    version: 1,
    createdById: "user_1",
    updatedById: "user_1",
    createdAt: new Date(),
    updatedAt: new Date(),
    deletedAt: null
  }
}

describe("computed record values", () => {
  it("collects lookup dependencies from linked record ids", () => {
    const relation = field({ id: "rel", type: "linkRecord", config: { linkedTableId: "customers" } })
    const lookup = field({ id: "lookup", type: "lookup", config: { relationFieldId: "rel", lookupFieldId: "name" } })

    const dependencies = lookupFieldDependencies([relation, lookup], [
      record("deal_1", "deals", { rel: ["customer_1"] }),
      record("deal_2", "deals", { rel: ["customer_2", "customer_1"] })
    ])

    expect([...dependencies.get("customers") ?? []].sort()).toEqual(["customer_1", "customer_2"])
  })

  it("applies lookup values from linked records", () => {
    const relation = field({ id: "rel", type: "linkRecord", config: { linkedTableId: "customers" } })
    const lookup = field({ id: "lookup", name: "客户名称", type: "lookup", config: { relationFieldId: "rel", lookupFieldId: "name" } })
    const customerName = field({ id: "name", tableId: "customers", name: "客户名称", type: "text", isPrimary: true })
    const deal = record("deal_1", "deals", { rel: ["customer_1", "missing"] })
    const customer = record("customer_1", "customers", { name: "辰星科技" })

    const [computed] = applyLookupValues({
      fields: [relation, lookup],
      records: [deal],
      fieldsByTable: new Map([["customers", [customerName]]]),
      recordsByTable: new Map([["customers", new Map([[customer.id, customer]])]])
    })

    expect(computed.values.lookup).toEqual(["辰星科技"])
  })

  it("applies rollup count and numeric aggregations from linked records", () => {
    const relation = field({ id: "rel", type: "linkRecord", config: { linkedTableId: "orders" } })
    const count = field({ id: "order_count", name: "订单数", type: "rollup", config: { relationFieldId: "rel", rollupFunction: "count" } })
    const sum = field({
      id: "order_total",
      name: "订单总额",
      type: "rollup",
      config: { relationFieldId: "rel", rollupFieldId: "amount", rollupFunction: "sum" }
    })
    const amount = field({ id: "amount", tableId: "orders", name: "金额", type: "number" })
    const customer = record("customer_1", "customers", { rel: ["order_1", "order_2"] })
    const orderA = record("order_1", "orders", { amount: 120 })
    const orderB = record("order_2", "orders", { amount: 80 })

    const [computed] = applyComputedValues({
      fields: [relation, count, sum],
      records: [customer],
      fieldsByTable: new Map([["orders", [amount]]]),
      recordsByTable: new Map([["orders", new Map([[orderA.id, orderA], [orderB.id, orderB]])]])
    })

    expect(computed.values.order_count).toBe(2)
    expect(computed.values.order_total).toBe(200)
  })

  it("applies formula values from numeric fields and rollups", () => {
    const quantity = field({ id: "quantity", name: "数量", type: "number" })
    const price = field({ id: "price", name: "单价", type: "number" })
    const discount = field({ id: "discount", name: "折扣", type: "number" })
    const total = field({ id: "total", name: "总价", type: "formula", config: { formulaExpression: "ROUND({数量} * {单价} - {折扣}, 2)" } })
    const order = record("order_1", "orders", { quantity: 3, price: 12, discount: 5 })

    const [computed] = applyComputedValues({
      fields: [quantity, price, discount, total],
      records: [order],
      fieldsByTable: new Map(),
      recordsByTable: new Map()
    })

    expect(computed.values.total).toBe(31)
  })
})
