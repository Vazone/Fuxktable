import { requireUser } from "@/server/auth/session"
import { apiHandler, readJson } from "@/server/common/http"
import { routeParams } from "@/server/common/route-params"
import { deleteAppPage, updateAppPage, updateAppPageSchema } from "@/server/modules/apps/app.service"

export async function PATCH(request: Request, context: { params: Promise<{ pageId: string }> }) {
  return apiHandler(async () => {
    const user = await requireUser(request)
    const { pageId } = await routeParams(context)
    const input = await readJson(request, updateAppPageSchema)
    return await updateAppPage(user.id, pageId, input)
  })
}

export async function DELETE(request: Request, context: { params: Promise<{ pageId: string }> }) {
  return apiHandler(async () => {
    const user = await requireUser(request)
    const { pageId } = await routeParams(context)
    return await deleteAppPage(user.id, pageId)
  })
}
