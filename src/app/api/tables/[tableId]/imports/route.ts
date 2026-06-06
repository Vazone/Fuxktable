import { requireUser } from "@/server/auth/session"
import { apiHandler, readJson } from "@/server/common/http"
import { routeParams } from "@/server/common/route-params"
import { importCsv, importCsvSchema } from "@/server/modules/imports/import.service"

export async function POST(request: Request, context: { params: Promise<{ tableId: string }> }) {
  return apiHandler(async () => {
    const user = await requireUser(request)
    const { tableId } = await routeParams(context)
    const input = await readJson(request, importCsvSchema)
    return { result: await importCsv(user.id, tableId, input) }
  })
}
