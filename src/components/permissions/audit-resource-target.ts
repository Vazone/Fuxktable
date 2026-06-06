import type { ResourcePermissionPane } from "@/components/permissions/permission-url-state"

export type AuditResourceTarget =
  | { section: "members"; label: string }
  | { section: "resources"; pane: ResourcePermissionPane; label: string; appId?: string; tableId?: string }

export type AuditResourceActivity = {
  tableId?: string | null
  resourceType?: string | null
  resourceId?: string | null
  payload?: Record<string, unknown> | null
}

function stringValue(value: unknown) {
  return typeof value === "string" && value.trim() ? value : null
}

function resourceIdHead(value?: string | null) {
  return value?.split(":")[0] || null
}

function payloadString(activity: AuditResourceActivity, key: string) {
  return stringValue(activity.payload?.[key])
}

function tablePaneForPayload(payload?: Record<string, unknown> | null): ResourcePermissionPane {
  if (!payload) return "tables"
  if ("importPolicy" in payload || "exportPolicy" in payload || "downloadPolicy" in payload || "deletePolicy" in payload || "copyPolicy" in payload || "automationPolicy" in payload || "sharePolicy" in payload) {
    return "actions"
  }
  if ("recordScope" in payload || "recordOwnerFieldId" in payload || "recordRule" in payload || "recordRoleRules" in payload) {
    return "records"
  }
  return "tables"
}

export function auditResourceTarget(activity: AuditResourceActivity): AuditResourceTarget | null {
  const resourceType = activity.resourceType ?? ""
  if (resourceType === "workspaceMember" || resourceType === "workspaceInvitation") {
    return { section: "members", label: "定位成员" }
  }
  if (resourceType === "app" || resourceType === "appMember") {
    const appId = payloadString(activity, "appId") ?? resourceIdHead(activity.resourceId)
    return { section: "resources", pane: "apps", label: "定位应用", ...(appId ? { appId } : {}) }
  }
  if (resourceType === "table" || resourceType === "tableMember") {
    const tableId = payloadString(activity, "tableId") ?? activity.tableId ?? resourceIdHead(activity.resourceId)
    return { section: "resources", pane: tablePaneForPayload(activity.payload), label: "定位表", ...(tableId ? { tableId } : {}) }
  }
  if (resourceType === "field") {
    const tableId = payloadString(activity, "tableId") ?? activity.tableId ?? null
    return { section: "resources", pane: "fields", label: "定位字段", ...(tableId ? { tableId } : {}) }
  }
  if (resourceType === "view") {
    const tableId = payloadString(activity, "tableId") ?? activity.tableId ?? null
    return { section: "resources", pane: "fields", label: "定位视图", ...(tableId ? { tableId } : {}) }
  }
  return null
}
