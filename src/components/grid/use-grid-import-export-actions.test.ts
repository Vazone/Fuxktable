import { describe, expect, it } from "vitest"
import { hasGridImportSource } from "@/components/grid/use-grid-import-export-actions"

describe("grid import and export actions", () => {
  it("detects whether an import has a usable source", () => {
    expect(hasGridImportSource("", null)).toBe(false)
    expect(hasGridImportSource("   ", null)).toBe(false)
    expect(hasGridImportSource("名称,状态\n任务 A,待处理", null)).toBe(true)
    expect(hasGridImportSource("", new File([""], "empty.csv"))).toBe(true)
  })
})
