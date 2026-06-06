import { describe, expect, it } from "vitest"
import { applyAuditResourceTargetParams, applyPermissionSectionParams, applyResourcePaneParams, permissionSectionFromValue, resourcePermissionPaneFromValue } from "@/components/permissions/permission-url-state"

describe("permission URL state helpers", () => {
  it("infers resource section and pane from focused app or table params", () => {
    expect(permissionSectionFromValue(null, "app-1")).toBe("resources")
    expect(permissionSectionFromValue("audit", "table-1")).toBe("audit")
    expect(resourcePermissionPaneFromValue(null, null, "app-1")).toBe("apps")
    expect(resourcePermissionPaneFromValue(null, "table-1")).toBe("tables")
  })

  it("cleans audit filters and incompatible focus when switching resource panes", () => {
    const params = new URLSearchParams({
      section: "audit",
      pane: "fields",
      appId: "app-1",
      tableId: "table-1",
      auditAction: "field.updated",
      auditQ: "field"
    })

    applyResourcePaneParams(params, "apps")

    expect(params.get("section")).toBe("resources")
    expect(params.get("pane")).toBe("apps")
    expect(params.get("appId")).toBe("app-1")
    expect(params.has("tableId")).toBe(false)
    expect(params.has("auditAction")).toBe(false)
    expect(params.has("auditQ")).toBe(false)
  })

  it("cleans resource focus and audit filters when switching to non-resource sections", () => {
    const params = new URLSearchParams({
      section: "resources",
      pane: "actions",
      tableId: "table-1",
      auditResourceType: "field"
    })

    applyPermissionSectionParams(params, "members", "actions")

    expect(params.get("section")).toBe("members")
    expect(params.has("pane")).toBe(false)
    expect(params.has("tableId")).toBe(false)
    expect(params.has("auditResourceType")).toBe(false)
  })

  it("keeps existing audit filters when intentionally switching to audit section", () => {
    const params = new URLSearchParams({
      section: "resources",
      pane: "fields",
      tableId: "table-1",
      auditAction: "field.updated"
    })

    applyPermissionSectionParams(params, "audit", "fields")

    expect(params.get("section")).toBe("audit")
    expect(params.has("pane")).toBe(false)
    expect(params.has("tableId")).toBe(false)
    expect(params.get("auditAction")).toBe("field.updated")
  })

  it("applies audit resource targets as clean permission center links", () => {
    const params = new URLSearchParams({
      section: "audit",
      userId: "user-1",
      appId: "stale-app",
      tableId: "stale-table",
      auditAction: "field.updated",
      auditQ: "field"
    })

    applyAuditResourceTargetParams(params, {
      section: "resources",
      pane: "fields",
      label: "定位字段",
      tableId: "table-2"
    })

    expect(params.get("section")).toBe("resources")
    expect(params.get("pane")).toBe("fields")
    expect(params.get("tableId")).toBe("table-2")
    expect(params.get("userId")).toBe("user-1")
    expect(params.has("appId")).toBe(false)
    expect(params.has("auditAction")).toBe(false)
    expect(params.has("auditQ")).toBe(false)
  })
})
