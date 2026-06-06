import { requireUser } from "@/server/auth/session"
import { apiHandler } from "@/server/common/http"
import { routeParams } from "@/server/common/route-params"
import { getApp } from "@/server/modules/apps/app.service"

export async function GET(request: Request, context: { params: Promise<{ appId: string }> }) {
  return apiHandler(async () => {
    const user = await requireUser(request)
    const { appId } = await routeParams(context)
    return { app: await getApp(user.id, appId) }
  })
}
