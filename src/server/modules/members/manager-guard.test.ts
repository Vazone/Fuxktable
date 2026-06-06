import { describe, expect, it } from "vitest"
import { wouldLeaveWithoutManager } from "@/server/modules/members/manager-guard"

describe("manager guard", () => {
  it("blocks demoting the last manager", () => {
    expect(wouldLeaveWithoutManager({ currentRole: "manager", nextRole: "viewer", managerCount: 1 })).toBe(true)
    expect(wouldLeaveWithoutManager({ currentRole: "manager", nextRole: "editor", managerCount: 1 })).toBe(true)
  })

  it("allows changes that keep at least one manager", () => {
    expect(wouldLeaveWithoutManager({ currentRole: "manager", nextRole: "viewer", managerCount: 2 })).toBe(false)
    expect(wouldLeaveWithoutManager({ currentRole: "manager", nextRole: "manager", managerCount: 1 })).toBe(false)
    expect(wouldLeaveWithoutManager({ currentRole: "editor", nextRole: "viewer", managerCount: 1 })).toBe(false)
    expect(wouldLeaveWithoutManager({ currentRole: undefined, nextRole: "viewer", managerCount: 1 })).toBe(false)
  })
})
