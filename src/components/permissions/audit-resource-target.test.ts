import { describe, expect, it } from "vitest"
import { auditResourceTarget } from "@/components/permissions/audit-resource-target"

describe("audit resource targets", () => {
  it("routes workspace member and invitation audits to the member section", () => {
    expect(auditResourceTarget({ resourceType: "workspaceMember", resourceId: "user-1" })).toEqual({ section: "members", label: "定位成员" })
    expect(auditResourceTarget({ resourceType: "workspaceInvitation", resourceId: "invite-1" })).toEqual({ section: "members", label: "定位成员" })
  })

  it("routes app audits to the app authorization pane", () => {
    expect(auditResourceTarget({ resourceType: "app", resourceId: "app-1", payload: {} })).toEqual({
      section: "resources",
      pane: "apps",
      label: "定位应用",
      appId: "app-1"
    })
    expect(auditResourceTarget({ resourceType: "appMember", resourceId: "app-1:user-1", payload: {} })).toEqual({
      section: "resources",
      pane: "apps",
      label: "定位应用",
      appId: "app-1"
    })
  })

  it("routes table audits to the most relevant resource pane", () => {
    expect(auditResourceTarget({ resourceType: "table", resourceId: "table-1", payload: { visibility: "private" } })).toEqual({
      section: "resources",
      pane: "tables",
      label: "定位表",
      tableId: "table-1"
    })
    expect(auditResourceTarget({ resourceType: "table", resourceId: "table-1", payload: { exportPolicy: "managers" } })).toEqual({
      section: "resources",
      pane: "actions",
      label: "定位表",
      tableId: "table-1"
    })
    expect(auditResourceTarget({ resourceType: "table", resourceId: "table-1", payload: { deletePolicy: "managers" } })).toEqual({
      section: "resources",
      pane: "actions",
      label: "定位表",
      tableId: "table-1"
    })
    expect(auditResourceTarget({ resourceType: "table", resourceId: "table-1", payload: { recordScope: "filter" } })).toEqual({
      section: "resources",
      pane: "records",
      label: "定位表",
      tableId: "table-1"
    })
  })

  it("routes field and view audits to the field and view pane", () => {
    expect(auditResourceTarget({ resourceType: "field", tableId: "table-1", resourceId: "field-1", payload: {} })).toEqual({
      section: "resources",
      pane: "fields",
      label: "定位字段",
      tableId: "table-1"
    })
    expect(auditResourceTarget({ resourceType: "view", tableId: "table-1", resourceId: "view-1", payload: {} })).toEqual({
      section: "resources",
      pane: "fields",
      label: "定位视图",
      tableId: "table-1"
    })
  })

  it("does not expose a misleading target for unsupported audit resources", () => {
    expect(auditResourceTarget({ resourceType: "audit", resourceId: "workspace-1", payload: { retentionDays: 30 } })).toBeNull()
    expect(auditResourceTarget({ resourceType: "unknown", resourceId: "x" })).toBeNull()
  })
})
