import { requireUser } from "@/server/auth/session"
import { apiHandler, readJson } from "@/server/common/http"
import { routeParams } from "@/server/common/route-params"
import { updateTableAccess, updateTableAccessSchema } from "@/server/modules/tables/table-permissions"

export async function PATCH(request: Request, context: { params: Promise<{ tableId: string }> }) {
  return apiHandler(async () => {
    const user = await requireUser(request)
    const { tableId } = await routeParams(context)
    const input = await readJson(request, updateTableAccessSchema)
    return { table: await updateTableAccess(user.id, tableId, input) }
  })
}
