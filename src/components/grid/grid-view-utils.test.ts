import { describe, expect, it } from "vitest"
import { viewTypeLabel } from "@/components/grid/grid-view-utils"

describe("grid view utils", () => {
  it("maps known view types to user-facing labels", () => {
    expect(viewTypeLabel("grid")).toBe("表格")
    expect(viewTypeLabel("kanban")).toBe("看板")
    expect(viewTypeLabel("calendar")).toBe("日历")
    expect(viewTypeLabel("gantt")).toBe("甘特")
    expect(viewTypeLabel("dashboard")).toBe("仪表盘")
    expect(viewTypeLabel("form")).toBe("表单")
  })
})
