import { emptyAuditFilters, writeAuditFiltersToParams } from "@/components/permissions/audit-filter-url"

export type PermissionSection = "members" | "overview" | "resources" | "governance" | "audit"
export type ResourcePermissionPane = "apps" | "tables" | "records" | "fields" | "actions"

export type PermissionResourceTarget =
  | { section: "members"; label: string }
  | { section: "resources"; pane: ResourcePermissionPane; label: string; appId?: string; tableId?: string }

export function permissionSectionFromValue(value: string | null, focusResourceId: string | null): PermissionSection {
  if (value === "members" || value === "overview" || value === "resources" || value === "governance" || value === "audit") return value
  return focusResourceId ? "resources" : "members"
}

export function resourcePermissionPaneFromValue(value: string | null, focusTableId: string | null, focusAppId: string | null = null): ResourcePermissionPane {
  if (value === "apps" || value === "tables" || value === "records" || value === "fields" || value === "actions") return value
  if (focusAppId) return "apps"
  return focusTableId ? "tables" : "apps"
}

export function clearPermissionResourceFocus(params: URLSearchParams) {
  params.delete("appId")
  params.delete("tableId")
}

export function clearPermissionAuditFilters(params: URLSearchParams) {
  writeAuditFiltersToParams(params, emptyAuditFilters)
}

function clearIncompatibleResourceFocus(params: URLSearchParams, pane: ResourcePermissionPane) {
  if (pane === "apps") {
    params.delete("tableId")
  } else {
    params.delete("appId")
  }
}

export function applyPermissionSectionParams(params: URLSearchParams, section: PermissionSection, activeResourcePane: ResourcePermissionPane) {
  params.set("section", section)
  if (section === "resources") {
    params.set("pane", activeResourcePane)
    clearIncompatibleResourceFocus(params, activeResourcePane)
  } else {
    params.delete("pane")
    clearPermissionResourceFocus(params)
  }
  if (section !== "audit") clearPermissionAuditFilters(params)
}

export function applyResourcePaneParams(params: URLSearchParams, pane: ResourcePermissionPane) {
  params.set("section", "resources")
  params.set("pane", pane)
  clearPermissionAuditFilters(params)
  clearIncompatibleResourceFocus(params, pane)
}

export function applyAuditResourceTargetParams(params: URLSearchParams, target: PermissionResourceTarget) {
  clearPermissionAuditFilters(params)
  clearPermissionResourceFocus(params)
  params.set("section", target.section)
  params.delete("pane")
  if (target.section === "resources") {
    params.set("pane", target.pane)
    if (target.appId) params.set("appId", target.appId)
    if (target.tableId) params.set("tableId", target.tableId)
  }
}
