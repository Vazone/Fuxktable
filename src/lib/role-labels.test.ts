import { describe, expect, it } from "vitest"
import { memberRoleLabel, workspaceRoleLabel } from "@/lib/role-labels"

describe("role labels", () => {
  it("localizes workspace roles", () => {
    expect(workspaceRoleLabel("owner")).toBe("所有者")
    expect(workspaceRoleLabel("admin")).toBe("管理员")
    expect(workspaceRoleLabel("editor")).toBe("编辑者")
    expect(workspaceRoleLabel("viewer")).toBe("查看者")
  })

  it("localizes app and table member roles", () => {
    expect(memberRoleLabel("manager")).toBe("管理者")
    expect(memberRoleLabel("editor")).toBe("编辑者")
    expect(memberRoleLabel("viewer")).toBe("查看者")
  })

  it("keeps unknown roles visible", () => {
    expect(workspaceRoleLabel("custom")).toBe("custom")
    expect(memberRoleLabel(undefined)).toBe("")
  })
})
