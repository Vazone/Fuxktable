import { describe, expect, it } from "vitest"
import { effectiveTableActions } from "@/server/modules/tables/table-permissions"

describe("effective table actions", () => {
  it("lets workspace owners manage every table", () => {
    expect(effectiveTableActions({ workspaceRole: "owner", tableVisibility: "private" })).toEqual([
      "read",
      "create",
      "update",
      "delete",
      "manage",
      "import",
      "export",
      "download",
      "copy",
      "automate",
      "share"
    ])
  })

  it("uses workspace visibility for default read access", () => {
    expect(effectiveTableActions({ workspaceRole: "viewer", tableVisibility: "workspace" })).toEqual(["read", "export", "download"])
    expect(effectiveTableActions({ workspaceRole: "viewer", tableVisibility: "private" })).toEqual([])
  })

  it("limits export to table managers when export policy is managers", () => {
    expect(effectiveTableActions({ workspaceRole: "viewer", tableVisibility: "workspace", exportPolicy: "managers" })).toEqual(["read", "download"])
    expect(
      effectiveTableActions({
        workspaceRole: "viewer",
        tableVisibility: "private",
        tableRole: "manager",
        exportPolicy: "managers"
      })
    ).toContain("export")
  })

  it("can disable export and share without removing manage permission", () => {
    expect(
      effectiveTableActions({
        workspaceRole: "owner",
        tableVisibility: "private",
        exportPolicy: "disabled",
        importPolicy: "disabled",
        downloadPolicy: "disabled",
        copyPolicy: "disabled",
        automationPolicy: "disabled",
        sharePolicy: "disabled"
      })
    ).toEqual(["read", "create", "update", "delete", "manage"])
  })

  it("limits import to table managers when import policy is managers", () => {
    expect(effectiveTableActions({ workspaceRole: "editor", tableVisibility: "workspace", importPolicy: "managers" })).toEqual([
      "read",
      "create",
      "update",
      "delete",
      "export",
      "download"
    ])
    expect(
      effectiveTableActions({
        workspaceRole: "viewer",
        tableVisibility: "private",
        tableRole: "manager",
        importPolicy: "managers"
      })
    ).toContain("import")
  })

  it("limits attachment download to table managers when download policy is managers", () => {
    expect(effectiveTableActions({ workspaceRole: "viewer", tableVisibility: "workspace", downloadPolicy: "managers" })).toEqual(["read", "export"])
    expect(
      effectiveTableActions({
        workspaceRole: "viewer",
        tableVisibility: "private",
        tableRole: "manager",
        downloadPolicy: "managers"
      })
    ).toContain("download")
  })

  it("keeps record delete member-scoped by default but can limit it to table managers", () => {
    expect(effectiveTableActions({ workspaceRole: "editor", tableVisibility: "workspace" })).toContain("delete")
    expect(effectiveTableActions({ workspaceRole: "editor", tableVisibility: "workspace", deletePolicy: "managers" })).toEqual([
      "read",
      "create",
      "update",
      "import",
      "export",
      "download"
    ])
    expect(
      effectiveTableActions({
        workspaceRole: "viewer",
        tableVisibility: "private",
        tableRole: "manager",
        deletePolicy: "managers"
      })
    ).toContain("delete")
  })

  it("can disable record delete without removing manage permission", () => {
    expect(effectiveTableActions({ workspaceRole: "owner", tableVisibility: "private", deletePolicy: "disabled" })).toEqual([
      "read",
      "create",
      "update",
      "manage",
      "import",
      "export",
      "download",
      "copy",
      "automate",
      "share"
    ])
  })

  it("keeps copy manager-only by default but can allow table editors", () => {
    expect(effectiveTableActions({ workspaceRole: "editor", tableVisibility: "workspace" })).not.toContain("copy")
    expect(effectiveTableActions({ workspaceRole: "editor", tableVisibility: "workspace", copyPolicy: "members" })).toContain("copy")
    expect(effectiveTableActions({ workspaceRole: "editor", tableVisibility: "workspace", copyPolicy: "disabled" })).not.toContain("copy")
  })

  it("keeps automation management manager-only and can disable it", () => {
    expect(effectiveTableActions({ workspaceRole: "editor", tableVisibility: "workspace" })).not.toContain("automate")
    expect(effectiveTableActions({ workspaceRole: "owner", tableVisibility: "private" })).toContain("automate")
    expect(effectiveTableActions({ workspaceRole: "owner", tableVisibility: "private", automationPolicy: "disabled" })).not.toContain("automate")
  })

  it("adds explicit table member permissions on top of workspace defaults", () => {
    expect(effectiveTableActions({ workspaceRole: "viewer", tableVisibility: "workspace", tableRole: "editor" })).toEqual([
      "read",
      "export",
      "download",
      "create",
      "update",
      "delete",
      "import"
    ])
  })

  it("grants private table access from explicit table membership", () => {
    expect(effectiveTableActions({ workspaceRole: "viewer", tableVisibility: "private", tableRole: "manager" })).toEqual([
      "read",
      "create",
      "update",
      "delete",
      "manage",
      "import",
      "export",
      "download",
      "copy",
      "automate",
      "share"
    ])
  })
})
