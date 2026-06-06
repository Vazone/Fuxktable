import { requireUser } from "@/server/auth/session"
import { apiHandler, readJson } from "@/server/common/http"
import { routeParams } from "@/server/common/route-params"
import { deleteView, updateView, updateViewSchema } from "@/server/modules/views/view.service"

export async function PATCH(request: Request, context: { params: Promise<{ viewId: string }> }) {
  return apiHandler(async () => {
    const user = await requireUser(request)
    const { viewId } = await routeParams(context)
    const input = await readJson(request, updateViewSchema)
    return { view: await updateView(user.id, viewId, input) }
  })
}

export async function DELETE(request: Request, context: { params: Promise<{ viewId: string }> }) {
  return apiHandler(async () => {
    const user = await requireUser(request)
    const { viewId } = await routeParams(context)
    return await deleteView(user.id, viewId)
  })
}
