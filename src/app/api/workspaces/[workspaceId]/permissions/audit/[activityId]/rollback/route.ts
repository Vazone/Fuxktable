import { requireUser } from "@/server/auth/session"
import { apiHandler } from "@/server/common/http"
import { routeParams } from "@/server/common/route-params"
import { rollbackPermissionActivity } from "@/server/modules/permissions/permission-rollback"

export async function POST(_request: Request, context: { params: Promise<{ workspaceId: string; activityId: string }> }) {
  return apiHandler(async () => {
    const user = await requireUser(_request)
    const { workspaceId, activityId } = await routeParams(context)
    return await rollbackPermissionActivity(user.id, workspaceId, activityId)
  })
}
