import { describe, expect, it } from "vitest"
import { buildFieldCreateConfig, defaultFieldDraft } from "@/components/grid/use-grid-field-actions"
import type { Table } from "@/lib/types"

function table(overrides: Partial<Table>): Table {
  return {
    id: "table_1",
    baseId: "base_1",
    name: "表",
    ...overrides
  }
}

describe("grid field actions", () => {
  it("builds default field drafts for new field forms", () => {
    expect(defaultFieldDraft()).toEqual({
      name: "",
      type: "text",
      options: "待处理,进行中,已完成",
      linkedTableId: "",
      relationFieldId: "",
      lookupFieldId: "",
      rollupFieldId: "",
      rollupFunction: "count",
      formulaExpression: ""
    })
  })

  it("builds select options and relation configs for created fields", () => {
    const baseTables = [table({ id: "linked_table" })]

    expect(buildFieldCreateConfig({ ...defaultFieldDraft(), type: "singleSelect", options: "高, 中 ,低" }, baseTables, "current_table")).toEqual({
      options: [
        { id: "opt_1", label: "高", color: "gray" },
        { id: "opt_2", label: "中", color: "sky" },
        { id: "opt_3", label: "低", color: "moss" }
      ]
    })
    expect(buildFieldCreateConfig({ ...defaultFieldDraft(), type: "linkRecord" }, baseTables, "current_table")).toEqual({
      linkedTableId: "linked_table",
      relationMode: "many"
    })
    expect(buildFieldCreateConfig({ ...defaultFieldDraft(), type: "linkRecord" }, [], "current_table")).toEqual({
      linkedTableId: "current_table",
      relationMode: "many"
    })
  })

  it("builds lookup, rollup and formula configs for created fields", () => {
    const baseTables: Table[] = []

    expect(buildFieldCreateConfig({ ...defaultFieldDraft(), type: "lookup", relationFieldId: "rel", lookupFieldId: "name" }, baseTables, "table")).toEqual({
      relationFieldId: "rel",
      lookupFieldId: "name"
    })
    expect(buildFieldCreateConfig({ ...defaultFieldDraft(), type: "rollup", relationFieldId: "rel", rollupFunction: "count", rollupFieldId: "amount" }, baseTables, "table")).toEqual({
      relationFieldId: "rel",
      rollupFunction: "count"
    })
    expect(buildFieldCreateConfig({ ...defaultFieldDraft(), type: "rollup", relationFieldId: "rel", rollupFunction: "sum", rollupFieldId: "amount" }, baseTables, "table")).toEqual({
      relationFieldId: "rel",
      rollupFunction: "sum",
      rollupFieldId: "amount"
    })
    expect(buildFieldCreateConfig({ ...defaultFieldDraft(), type: "formula", formulaExpression: "{数量} * {单价}" }, baseTables, "table")).toEqual({
      formulaExpression: "{数量} * {单价}"
    })
  })
})
