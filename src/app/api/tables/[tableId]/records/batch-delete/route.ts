import { requireUser } from "@/server/auth/session"
import { apiHandler, readJson } from "@/server/common/http"
import { routeParams } from "@/server/common/route-params"
import { batchDeleteRecordsSchema } from "@/server/common/schemas"
import { batchDeleteRecords } from "@/server/modules/records/record.service"

export async function DELETE(request: Request, context: { params: Promise<{ tableId: string }> }) {
  return apiHandler(async () => {
    const user = await requireUser(request)
    const { tableId } = await routeParams(context)
    const input = await readJson(request, batchDeleteRecordsSchema)
    return await batchDeleteRecords(user.id, tableId, input)
  })
}
