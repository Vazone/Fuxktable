import { describe, expect, it } from "vitest"
import { workspaceOwnerIntegrity } from "@/components/permissions/permission-governance"

const workspace = { ownerId: "u1" }

describe("workspaceOwnerIntegrity", () => {
  it("accepts exactly one owner role matching workspace ownerId", () => {
    expect(workspaceOwnerIntegrity(workspace, [{ userId: "u1", role: "owner", user: { email: "owner@example.com" } }])).toMatchObject({
      consistent: true,
      ownerRoleCount: 1,
      ownerIdMemberRole: "owner",
      ownerIdMemberLabel: "owner@example.com"
    })
  })

  it("flags when ownerId member is not an owner role", () => {
    expect(
      workspaceOwnerIntegrity(workspace, [
        { userId: "u1", role: "admin", user: { email: "old@example.com" } },
        { userId: "u2", role: "owner", user: { email: "new@example.com" } }
      ])
    ).toMatchObject({
      consistent: false,
      ownerRoleCount: 1,
      ownerIdMemberRole: "admin",
      ownerIdMemberLabel: "old@example.com",
      ownerRoleLabels: ["new@example.com"]
    })
  })

  it("flags multiple owner role members", () => {
    expect(
      workspaceOwnerIntegrity(workspace, [
        { userId: "u1", role: "owner" },
        { userId: "u2", role: "owner" }
      ])
    ).toMatchObject({
      consistent: false,
      ownerRoleCount: 2
    })
  })

  it("flags missing ownerId membership", () => {
    expect(workspaceOwnerIntegrity(workspace, [{ userId: "u2", role: "owner" }])).toMatchObject({
      consistent: false,
      ownerRoleCount: 1,
      ownerIdMemberRole: null
    })
  })
})
