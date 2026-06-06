import { describe, expect, it } from "vitest"
import { nextApprovalState } from "@/server/modules/workflows/approval-state"

describe("approval state transitions", () => {
  it("moves empty or draft records into review", () => {
    expect(nextApprovalState(null, "submit")).toEqual({ from: null, to: "review" })
    expect(nextApprovalState("draft", "submit")).toEqual({ from: "draft", to: "review" })
  })

  it("allows approval decisions only while under review", () => {
    expect(nextApprovalState("review", "approve")).toEqual({ from: "review", to: "approved" })
    expect(nextApprovalState("review", "reject")).toEqual({ from: "review", to: "rejected" })
    expect(() => nextApprovalState("draft", "approve")).toThrow("Cannot approve approval")
  })

  it("can reopen terminal approval states", () => {
    expect(nextApprovalState("approved", "reopen")).toEqual({ from: "approved", to: "draft" })
    expect(nextApprovalState("rejected", "reopen")).toEqual({ from: "rejected", to: "draft" })
  })
})
