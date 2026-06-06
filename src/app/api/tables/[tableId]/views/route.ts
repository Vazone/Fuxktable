import { requireUser } from "@/server/auth/session"
import { apiHandler, readJson } from "@/server/common/http"
import { routeParams } from "@/server/common/route-params"
import { createView, createViewSchema } from "@/server/modules/views/view.service"

export async function POST(request: Request, context: { params: Promise<{ tableId: string }> }) {
  return apiHandler(async () => {
    const user = await requireUser(request)
    const { tableId } = await routeParams(context)
    const body = await readJson(request, createViewSchema.omit({ tableId: true }))
    const input = createViewSchema.parse({ ...body, tableId })
    return { view: await createView(user.id, input) }
  })
}
