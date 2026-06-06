import { requireUser } from "@/server/auth/session"
import { apiHandler, getQueryNumber, readJson } from "@/server/common/http"
import { routeParams } from "@/server/common/route-params"
import { createRecordSchema } from "@/server/common/schemas"
import { createRecord, listRecords } from "@/server/modules/records/record.service"

export async function GET(request: Request, context: { params: Promise<{ tableId: string }> }) {
  return apiHandler(async () => {
    const user = await requireUser(request)
    const { tableId } = await routeParams(context)
    const url = new URL(request.url)
    return await listRecords(user.id, tableId, {
      viewId: url.searchParams.get("viewId"),
      page: getQueryNumber(url, "page", 1, { min: 1 }),
      pageSize: getQueryNumber(url, "pageSize", 50, { min: 1, max: 200 })
    })
  })
}

export async function POST(request: Request, context: { params: Promise<{ tableId: string }> }) {
  return apiHandler(async () => {
    const user = await requireUser(request)
    const { tableId } = await routeParams(context)
    const input = await readJson(request, createRecordSchema)
    return { record: await createRecord(user.id, tableId, input) }
  })
}
