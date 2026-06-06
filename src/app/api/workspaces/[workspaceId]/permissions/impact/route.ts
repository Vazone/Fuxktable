import { requireUser } from "@/server/auth/session"
import { apiHandler, readJson } from "@/server/common/http"
import { routeParams } from "@/server/common/route-params"
import { permissionImpactSchema, previewPermissionImpact } from "@/server/modules/permissions/impact-preview"

export async function POST(request: Request, context: { params: Promise<{ workspaceId: string }> }) {
  return apiHandler(async () => {
    const user = await requireUser(request)
    const { workspaceId } = await routeParams(context)
    const input = await readJson(request, permissionImpactSchema)
    return await previewPermissionImpact(user.id, workspaceId, input)
  })
}
