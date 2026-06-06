import { NextResponse } from "next/server"
import { requireUser } from "@/server/auth/session"
import { apiHandler } from "@/server/common/http"
import { routeParams } from "@/server/common/route-params"
import { exportPermissionAuditCsv, getPermissionAudit } from "@/server/modules/permissions/permission-audit"

function auditFilters(url: URL) {
  const limit = Number(url.searchParams.get("limit") ?? 30)
  return {
    action: url.searchParams.get("action"),
    actorId: url.searchParams.get("actorId"),
    tableId: url.searchParams.get("tableId"),
    resourceType: url.searchParams.get("resourceType"),
    resourceId: url.searchParams.get("resourceId"),
    q: url.searchParams.get("q"),
    limit
  }
}

export async function GET(request: Request, context: { params: Promise<{ workspaceId: string }> }) {
  return apiHandler(async () => {
    const user = await requireUser(request)
    const { workspaceId } = await routeParams(context)
    const url = new URL(request.url)
    const filters = auditFilters(url)
    if (url.searchParams.get("format") === "csv") {
      const csv = await exportPermissionAuditCsv(user.id, workspaceId, filters)
      return new NextResponse(`\uFEFF${csv}`, {
        headers: {
          "content-type": "text/csv; charset=utf-8",
          "content-disposition": `attachment; filename="permission-audit-${workspaceId}.csv"`
        }
      })
    }
    return await getPermissionAudit(user.id, workspaceId, filters)
  })
}
