import { requireUser } from "@/server/auth/session"
import { apiHandler, readJson } from "@/server/common/http"
import { routeParams } from "@/server/common/route-params"
import { updateAppAccess, updateAppAccessSchema } from "@/server/modules/apps/app.service"

export async function PATCH(request: Request, context: { params: Promise<{ appId: string }> }) {
  return apiHandler(async () => {
    const user = await requireUser(request)
    const { appId } = await routeParams(context)
    const input = await readJson(request, updateAppAccessSchema)
    return await updateAppAccess(user.id, appId, input)
  })
}
