import { describe, expect, it } from "vitest"
import { buildDefaultViewConfig, gridViewNamePrefix } from "@/components/grid/use-grid-view-actions"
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

describe("grid view actions", () => {
  const name = field({ id: "name", name: "名称", isPrimary: true, sortOrder: 1 })
  const status = field({ id: "status", name: "状态", type: "singleSelect", sortOrder: 2 })
  const start = field({ id: "start", name: "开始日期", type: "date", config: { semantic: { role: "startDate" } }, sortOrder: 3 })
  const due = field({ id: "due", name: "截止日期", type: "date", config: { semantic: { role: "dueDate" } }, sortOrder: 4 })
  const amount = field({ id: "amount", name: "金额", type: "number", sortOrder: 5 })

  it("builds default configs for specialized views from table fields", () => {
    const fields = [name, status, start, due, amount]
    const baseConfig = { hiddenFieldIds: ["amount"] }

    expect(buildDefaultViewConfig("kanban", fields, baseConfig)).toMatchObject({
      hiddenFieldIds: ["amount"],
      kanban: { groupFieldId: "status", titleFieldId: "name" }
    })
    expect(buildDefaultViewConfig("calendar", fields, baseConfig)).toMatchObject({
      calendar: { dateFieldId: "due", titleFieldId: "name" }
    })
    expect(buildDefaultViewConfig("gantt", fields, baseConfig)).toMatchObject({
      gantt: { startFieldId: "start", endFieldId: "due", titleFieldId: "name", groupFieldId: "status" }
    })
    expect(buildDefaultViewConfig("dashboard", fields, baseConfig)).toMatchObject({
      dashboard: { groupFieldId: "status", metricFieldId: "amount", dateFieldId: "due" }
    })
    expect(buildDefaultViewConfig("form", fields, baseConfig)).toMatchObject({
      form: { description: "提交后会写入当前数据表", submitLabel: "提交" }
    })
  })

  it("maps view types to default Chinese name prefixes", () => {
    expect(gridViewNamePrefix("grid")).toBe("表格")
    expect(gridViewNamePrefix("kanban")).toBe("看板")
    expect(gridViewNamePrefix("calendar")).toBe("日历")
    expect(gridViewNamePrefix("gantt")).toBe("甘特")
    expect(gridViewNamePrefix("dashboard")).toBe("仪表盘")
    expect(gridViewNamePrefix("form")).toBe("表单")
  })
})
