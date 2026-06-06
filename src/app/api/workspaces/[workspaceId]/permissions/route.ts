import { requireUser } from "@/server/auth/session"
import { apiHandler } from "@/server/common/http"
import { routeParams } from "@/server/common/route-params"
import { getWorkspacePermissionOverview } from "@/server/modules/permissions/effective-permissions"

export async function GET(request: Request, context: { params: Promise<{ workspaceId: string }> }) {
  return apiHandler(async () => {
    const user = await requireUser(request)
    const { workspaceId } = await routeParams(context)
    const url = new URL(request.url)
    return await getWorkspacePermissionOverview(user.id, workspaceId, url.searchParams.get("userId"))
  })
}
