import { requireUser } from "@/server/auth/session"
import { apiHandler, readJson } from "@/server/common/http"
import { routeParams } from "@/server/common/route-params"
import { createAppPageBlock, createAppPageBlockSchema } from "@/server/modules/apps/app.service"

export async function POST(request: Request, context: { params: Promise<{ pageId: string }> }) {
  return apiHandler(async () => {
    const user = await requireUser(request)
    const { pageId } = await routeParams(context)
    const input = await readJson(request, createAppPageBlockSchema)
    return await createAppPageBlock(user.id, pageId, input)
  })
}
