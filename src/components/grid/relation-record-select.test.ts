import { describe, expect, it } from "vitest"
import { relationOptionLabel } from "@/components/grid/relation-record-utils"

describe("relation record select helpers", () => {
  it("uses resolved record titles and falls back to short ids", () => {
    expect(relationOptionLabel([{ id: "rec_customer", label: "辰星科技" }], "rec_customer")).toBe("辰星科技")
    expect(relationOptionLabel([], "rec_123456789")).toBe("记录 rec_1234")
  })
})
