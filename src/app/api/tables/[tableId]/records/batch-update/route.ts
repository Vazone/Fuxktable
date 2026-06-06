import { requireUser } from "@/server/auth/session"
import { apiHandler, readJson } from "@/server/common/http"
import { routeParams } from "@/server/common/route-params"
import { batchUpdateRecordsSchema } from "@/server/common/schemas"
import { batchUpdateRecords } from "@/server/modules/records/record.service"

export async function PATCH(request: Request, context: { params: Promise<{ tableId: string }> }) {
  return apiHandler(async () => {
    const user = await requireUser(request)
    const { tableId } = await routeParams(context)
    const input = await readJson(request, batchUpdateRecordsSchema)
    return await batchUpdateRecords(user.id, tableId, input)
  })
}
