import { describe, expect, it } from "vitest"
import { siblingTableCreateInput, tableFirstViewHref } from "@/components/grid/use-grid-create-table-actions"
import type { Table } from "@/lib/types"

describe("grid create table actions", () => {
  it("builds a trimmed sibling table create payload", () => {
    expect(siblingTableCreateInput("base_1", "  客户台账  ")).toEqual({
      baseId: "base_1",
      name: "客户台账",
      icon: "客"
    })
  })

  it("skips empty table names and missing bases", () => {
    expect(siblingTableCreateInput("base_1", "  ")).toBeNull()
    expect(siblingTableCreateInput(null, "客户")).toBeNull()
  })

  it("navigates to the first view or default view fallback", () => {
    expect(tableFirstViewHref(table({ id: "table_1", views: [{ id: "view_1" }] }))).toBe("/tables/table_1/views/view_1")
    expect(tableFirstViewHref(table({ id: "table_2", views: [] }))).toBe("/tables/table_2/views/default")
  })
})

function table(overrides: Partial<Table>): Table {
  return {
    id: "table_1",
    baseId: "base_1",
    name: "表",
    fields: [],
    views: [],
    ...overrides
  }
}
