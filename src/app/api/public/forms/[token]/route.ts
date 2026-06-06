import { apiHandler } from "@/server/common/http"
import { routeParams } from "@/server/common/route-params"
import { getPublicForm } from "@/server/modules/forms/form-share.service"

export async function GET(_request: Request, context: { params: Promise<{ token: string }> }) {
  return apiHandler(async () => {
    const { token } = await routeParams(context)
    return await getPublicForm(token)
  })
}
