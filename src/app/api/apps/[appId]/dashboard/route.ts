import { requireUser } from "@/server/auth/session"
import { apiHandler, getQueryNumber } from "@/server/common/http"
import { routeParams } from "@/server/common/route-params"
import { appDashboardOptionsSchema, getAppDashboard } from "@/server/modules/apps/app-dashboard.service"

export async function GET(request: Request, context: { params: Promise<{ appId: string }> }) {
  return apiHandler(async () => {
    const user = await requireUser(request)
    const { appId } = await routeParams(context)
    const url = new URL(request.url)
    const options = appDashboardOptionsSchema.parse({
      limit: getQueryNumber(url, "limit", 6, { min: 1, max: 12 })
    })
    return await getAppDashboard(user.id, appId, options)
  })
}
