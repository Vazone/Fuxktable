import { requireUser } from "@/server/auth/session"
import { apiHandler, readJson } from "@/server/common/http"
import { routeParams } from "@/server/common/route-params"
import { deleteBase, getBase, updateBase, updateBaseSchema } from "@/server/modules/bases/base.service"

export async function GET(request: Request, context: { params: Promise<{ baseId: string }> }) {
  return apiHandler(async () => {
    const user = await requireUser(request)
    const { baseId } = await routeParams(context)
    return { base: await getBase(user.id, baseId) }
  })
}

export async function PATCH(request: Request, context: { params: Promise<{ baseId: string }> }) {
  return apiHandler(async () => {
    const user = await requireUser(request)
    const { baseId } = await routeParams(context)
    const input = await readJson(request, updateBaseSchema)
    return { base: await updateBase(user.id, baseId, input) }
  })
}

export async function DELETE(request: Request, context: { params: Promise<{ baseId: string }> }) {
  return apiHandler(async () => {
    const user = await requireUser(request)
    const { baseId } = await routeParams(context)
    return { base: await deleteBase(user.id, baseId) }
  })
}
