import { requireUser } from "@/server/auth/session"
import { apiHandler, readJson } from "@/server/common/http"
import { routeParams } from "@/server/common/route-params"
import { approvalTransitionSchema } from "@/server/common/schemas"
import { transitionApprovalRecord } from "@/server/modules/workflows/approval.service"

export async function POST(request: Request, context: { params: Promise<{ recordId: string }> }) {
  return apiHandler(async () => {
    const user = await requireUser(request)
    const { recordId } = await routeParams(context)
    const input = await readJson(request, approvalTransitionSchema)
    return { record: await transitionApprovalRecord(user.id, recordId, input) }
  })
}
