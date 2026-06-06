import { requireUser } from "@/server/auth/session"
import { apiHandler, readJson } from "@/server/common/http"
import { routeParams } from "@/server/common/route-params"
import { updateFieldSchema } from "@/server/common/schemas"
import { deleteField, updateField } from "@/server/modules/fields/field.service"

export async function PATCH(request: Request, context: { params: Promise<{ fieldId: string }> }) {
  return apiHandler(async () => {
    const user = await requireUser(request)
    const { fieldId } = await routeParams(context)
    const input = await readJson(request, updateFieldSchema)
    return { field: await updateField(user.id, fieldId, input) }
  })
}

export async function DELETE(request: Request, context: { params: Promise<{ fieldId: string }> }) {
  return apiHandler(async () => {
    const user = await requireUser(request)
    const { fieldId } = await routeParams(context)
    return await deleteField(user.id, fieldId)
  })
}
