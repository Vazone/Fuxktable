import { requireUser } from "@/server/auth/session"
import { apiHandler, getQueryNumber } from "@/server/common/http"
import { routeParams } from "@/server/common/route-params"
import { listActivitiesOptionsSchema, listTableActivities } from "@/server/modules/activities/activity.service"

export async function GET(request: Request, context: { params: Promise<{ tableId: string }> }) {
  return apiHandler(async () => {
    const user = await requireUser(request)
    const { tableId } = await routeParams(context)
    const url = new URL(request.url)
    const options = listActivitiesOptionsSchema.parse({
      page: getQueryNumber(url, "page", 1, { min: 1 }),
      pageSize: getQueryNumber(url, "pageSize", 30, { min: 1, max: 100 })
    })
    return await listTableActivities(user.id, tableId, options)
  })
}
