import { requireUser } from "@/server/auth/session"
import { apiHandler } from "@/server/common/http"
import { routeParams } from "@/server/common/route-params"
import { duplicateView } from "@/server/modules/views/view.service"

export async function POST(request: Request, context: { params: Promise<{ viewId: string }> }) {
  return apiHandler(async () => {
    const user = await requireUser(request)
    const { viewId } = await routeParams(context)
    return { view: await duplicateView(user.id, viewId) }
  })
}
