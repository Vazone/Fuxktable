import { requireUser } from "@/server/auth/session"
import { apiHandler, getQueryNumber } from "@/server/common/http"
import { routeParams } from "@/server/common/route-params"
import { listAutomationRuns } from "@/server/modules/automations/automation.service"

export async function GET(request: Request, context: { params: Promise<{ automationId: string }> }) {
  return apiHandler(async () => {
    const user = await requireUser(request)
    const { automationId } = await routeParams(context)
    const url = new URL(request.url)
    return await listAutomationRuns(user.id, automationId, {
      page: getQueryNumber(url, "page", 1, { min: 1 }),
      pageSize: getQueryNumber(url, "pageSize", 30, { min: 1, max: 100 })
    })
  })
}
