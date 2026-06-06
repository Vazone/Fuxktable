import { requireUser } from "@/server/auth/session"
import { apiHandler, readJson } from "@/server/common/http"
import { routeParams } from "@/server/common/route-params"
import { createAppPage, createAppPageSchema } from "@/server/modules/apps/app.service"

export async function POST(request: Request, context: { params: Promise<{ appId: string }> }) {
  return apiHandler(async () => {
    const user = await requireUser(request)
    const { appId } = await routeParams(context)
    const input = await readJson(request, createAppPageSchema)
    return await createAppPage(user.id, appId, input)
  })
}
