import { describe, expect, it } from "vitest"
import { buildAppDashboardSummary } from "@/server/modules/apps/app-dashboard.service"

function field(overrides: Record<string, unknown>) {
  return {
    id: "field_1",
    name: "字段",
    type: "text",
    config: {},
    sortOrder: 1000,
    ...overrides
  }
}

function semantic(role: string) {
  return { semantic: { role } }
}

function record(id: string, values: Record<string, unknown>) {
  return {
    id,
    tableId: "table_1",
    values,
    version: 1,
    createdById: "user_1",
    updatedById: "user_1",
    createdAt: new Date(),
    updatedAt: new Date(),
    deletedAt: null
  }
}

describe("app dashboard summary", () => {
  it("summarizes records by semantic fields", () => {
    const status = field({
      id: "status",
      name: "状态",
      type: "singleSelect",
      config: {
        ...semantic("status"),
        options: [
          { id: "todo", label: "待处理", color: "gray" },
          { id: "done", label: "已完成", color: "moss" }
        ]
      }
    })
    const amount = field({ id: "amount", name: "金额", type: "number", config: semantic("amount") })
    const completed = field({ id: "completed", name: "完成", type: "checkbox", config: semantic("completed") })
    const dueDate = field({ id: "due", name: "截止日期", type: "date", config: semantic("dueDate") })

    const summary = buildAppDashboardSummary([
      {
        id: "table_1",
        name: "任务",
        icon: "任",
        fields: [status, amount, completed, dueDate],
        views: [{ id: "view_1", type: "grid" }],
        records: [
          record("record_1", { status: "todo", amount: 100, completed: false, due: "2099-01-01" }),
          record("record_2", { status: "done", amount: 50, completed: true, due: "2099-01-02" })
        ]
      }
    ])

    expect(summary.totals.recordCount).toBe(2)
    expect(summary.totals.completed).toBe(1)
    expect(summary.totals.completionRate).toBe(50)
    expect(summary.totals.metricTotal).toBe(150)
    expect(summary.tables[0]).toMatchObject({
      tableId: "table_1",
      tableName: "任务",
      recordCount: 2,
      completed: 1,
      completionRate: 50,
      metricFieldName: "金额",
      metricTotal: 150,
      groupFieldName: "状态",
      groups: [
        { label: "待处理", color: "gray", count: 1 },
        { label: "已完成", color: "moss", count: 1 }
      ]
    })
  })

  it("handles apps without base tables", () => {
    expect(buildAppDashboardSummary([])).toEqual({
      totals: {
        tableCount: 0,
        recordCount: 0,
        completed: 0,
        completionRate: null,
        metricTotal: 0,
        dueSoon: 0
      },
      tables: []
    })
  })
})
