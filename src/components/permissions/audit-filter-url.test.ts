import { describe, expect, it } from "vitest"
import { auditFiltersFromParams, clearAuditFilterValue, emptyAuditFilters, hasAuditFilters, writeAuditFiltersToParams, type AuditFilters } from "@/components/permissions/audit-filter-url"

describe("audit filter URL helpers", () => {
  it("reads permission audit filters from URL params", () => {
    const params = new URLSearchParams({
      section: "audit",
      auditAction: "field.updated",
      auditActorId: "user-1",
      auditTableId: "table-1",
      auditResourceType: "field",
      auditResourceId: "field-1",
      auditQ: "secret field"
    })

    expect(auditFiltersFromParams(params)).toEqual({
      action: "field.updated",
      actorId: "user-1",
      tableId: "table-1",
      resourceType: "field",
      resourceId: "field-1",
      q: "secret field"
    })
  })

  it("writes filters without dropping unrelated permission center state", () => {
    const params = new URLSearchParams({
      section: "audit",
      userId: "user-1",
      auditAction: "old.action",
      auditQ: "old"
    })

    writeAuditFiltersToParams(params, {
      ...emptyAuditFilters,
      action: "view.updated",
      resourceType: "view",
      resourceId: " view-1 ",
      q: " form view "
    })

    expect(params.get("section")).toBe("audit")
    expect(params.get("userId")).toBe("user-1")
    expect(params.get("auditAction")).toBe("view.updated")
    expect(params.get("auditResourceType")).toBe("view")
    expect(params.get("auditResourceId")).toBe("view-1")
    expect(params.get("auditQ")).toBe("form view")
    expect(params.has("auditActorId")).toBe(false)
    expect(params.has("auditTableId")).toBe(false)
  })

  it("treats whitespace-only free text filters as empty", () => {
    expect(hasAuditFilters({ ...emptyAuditFilters, resourceId: "  ", q: "\t" })).toBe(false)
    expect(hasAuditFilters({ ...emptyAuditFilters, q: "member@example.com" })).toBe(true)
  })

  it("clears one filter value without mutating the current filters", () => {
    const filters: AuditFilters = {
      action: "field.updated",
      actorId: "user-1",
      tableId: "",
      resourceType: "field",
      resourceId: "field-1",
      q: "secret"
    }

    const next = clearAuditFilterValue(filters, "q")

    expect(next).toEqual({ ...filters, q: "" })
    expect(filters.q).toBe("secret")
    expect(next).not.toBe(filters)
  })
})
