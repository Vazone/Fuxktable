import { requireUser } from "@/server/auth/session"
import { apiHandler, readJson } from "@/server/common/http"
import { routeParams } from "@/server/common/route-params"
import { deleteAppPageBlock, updateAppPageBlock, updateAppPageBlockSchema } from "@/server/modules/apps/app.service"

export async function PATCH(request: Request, context: { params: Promise<{ blockId: string }> }) {
  return apiHandler(async () => {
    const user = await requireUser(request)
    const { blockId } = await routeParams(context)
    const input = await readJson(request, updateAppPageBlockSchema)
    return await updateAppPageBlock(user.id, blockId, input)
  })
}

export async function DELETE(request: Request, context: { params: Promise<{ blockId: string }> }) {
  return apiHandler(async () => {
    const user = await requireUser(request)
    const { blockId } = await routeParams(context)
    return await deleteAppPageBlock(user.id, blockId)
  })
}
