import { requireUser } from "@/server/auth/session"
import { apiHandler, readJson } from "@/server/common/http"
import { routeParams } from "@/server/common/route-params"
import { duplicateAppPage, duplicateAppPageSchema } from "@/server/modules/apps/app.service"

export async function POST(request: Request, context: { params: Promise<{ pageId: string }> }) {
  return apiHandler(async () => {
    const user = await requireUser(request)
    const { pageId } = await routeParams(context)
    const input = await readJson(request, duplicateAppPageSchema)
    return await duplicateAppPage(user.id, pageId, input)
  })
}
