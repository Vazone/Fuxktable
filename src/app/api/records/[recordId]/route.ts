import { requireUser } from "@/server/auth/session"
import { apiHandler, readJson } from "@/server/common/http"
import { routeParams } from "@/server/common/route-params"
import { updateRecordSchema } from "@/server/common/schemas"
import { deleteRecord, updateRecord } from "@/server/modules/records/record.service"

export async function PATCH(request: Request, context: { params: Promise<{ recordId: string }> }) {
  return apiHandler(async () => {
    const user = await requireUser(request)
    const { recordId } = await routeParams(context)
    const input = await readJson(request, updateRecordSchema)
    return { record: await updateRecord(user.id, recordId, input) }
  })
}

export async function DELETE(request: Request, context: { params: Promise<{ recordId: string }> }) {
  return apiHandler(async () => {
    const user = await requireUser(request)
    const { recordId } = await routeParams(context)
    return await deleteRecord(user.id, recordId)
  })
}
