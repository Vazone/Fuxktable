import { requireUser } from "@/server/auth/session"
import { apiHandler, readJson } from "@/server/common/http"
import { routeParams } from "@/server/common/route-params"
import { formShareOptionsSchema } from "@/server/common/schemas"
import { getFormShare, getOrCreateFormShare, updateFormShare } from "@/server/modules/forms/form-share.service"

export async function GET(request: Request, context: { params: Promise<{ viewId: string }> }) {
  return apiHandler(async () => {
    const user = await requireUser(request)
    const { viewId } = await routeParams(context)
    return await getFormShare(user.id, viewId)
  })
}

export async function POST(request: Request, context: { params: Promise<{ viewId: string }> }) {
  return apiHandler(async () => {
    const user = await requireUser(request)
    const { viewId } = await routeParams(context)
    const input = await readJson(request, formShareOptionsSchema)
    return { share: await getOrCreateFormShare(user.id, viewId, input) }
  })
}

export async function PATCH(request: Request, context: { params: Promise<{ viewId: string }> }) {
  return apiHandler(async () => {
    const user = await requireUser(request)
    const { viewId } = await routeParams(context)
    const input = await readJson(request, formShareOptionsSchema)
    return { share: await updateFormShare(user.id, viewId, input) }
  })
}
