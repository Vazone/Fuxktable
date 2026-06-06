import { requireUser } from "@/server/auth/session"
import { apiHandler, readJson } from "@/server/common/http"
import { routeParams } from "@/server/common/route-params"
import { createFieldSchema } from "@/server/common/schemas"
import { createField } from "@/server/modules/fields/field.service"

export async function POST(request: Request, context: { params: Promise<{ tableId: string }> }) {
  return apiHandler(async () => {
    const user = await requireUser(request)
    const { tableId } = await routeParams(context)
    const input = await readJson(request, createFieldSchema)
    return { field: await createField(user.id, tableId, input) }
  })
}
