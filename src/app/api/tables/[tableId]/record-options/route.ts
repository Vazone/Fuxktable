import { requireUser } from "@/server/auth/session"
import { apiHandler, getQueryNumber } from "@/server/common/http"
import { routeParams } from "@/server/common/route-params"
import { listRecordOptions } from "@/server/modules/records/record.service"

export async function GET(request: Request, context: { params: Promise<{ tableId: string }> }) {
  return apiHandler(async () => {
    const user = await requireUser(request)
    const { tableId } = await routeParams(context)
    const url = new URL(request.url)
    return await listRecordOptions(user.id, tableId, {
      q: url.searchParams.get("q"),
      limit: getQueryNumber(url, "limit", 50, { min: 1, max: 200 })
    })
  })
}
