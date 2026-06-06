import { apiHandler, enforceRateLimit, rateLimitKey, readJson } from "@/server/common/http"
import { routeParams } from "@/server/common/route-params"
import { createRecordSchema } from "@/server/common/schemas"
import { submitPublicForm } from "@/server/modules/forms/form-share.service"

export async function POST(request: Request, context: { params: Promise<{ token: string }> }) {
  return apiHandler(async () => {
    const { token } = await routeParams(context)
    enforceRateLimit({ key: rateLimitKey(request, `public-form.${token}.submit`), limit: 30, windowMs: 60 * 1000 })
    const input = await readJson(request, createRecordSchema)
    return await submitPublicForm(token, input)
  })
}
