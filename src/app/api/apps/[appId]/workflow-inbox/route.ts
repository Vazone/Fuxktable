import { requireUser } from "@/server/auth/session"
import { apiHandler, getQueryNumber } from "@/server/common/http"
import { routeParams } from "@/server/common/route-params"
import { listApprovalInbox, listApprovalInboxOptionsSchema } from "@/server/modules/workflows/approval-inbox.service"

export async function GET(request: Request, context: { params: Promise<{ appId: string }> }) {
  return apiHandler(async () => {
    const user = await requireUser(request)
    const { appId } = await routeParams(context)
    const url = new URL(request.url)
    const options = listApprovalInboxOptionsSchema.parse({
      limit: getQueryNumber(url, "limit", 10, { min: 1, max: 50 })
    })
    return await listApprovalInbox(user.id, appId, options)
  })
}
