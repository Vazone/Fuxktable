import { requireUser } from "@/server/auth/session"
import { apiHandler, readJson } from "@/server/common/http"
import { routeParams } from "@/server/common/route-params"
import { deleteTable, getTable, updateTable, updateTableSchema } from "@/server/modules/tables/table.service"

export async function GET(request: Request, context: { params: Promise<{ tableId: string }> }) {
  return apiHandler(async () => {
    const user = await requireUser(request)
    const { tableId } = await routeParams(context)
    return { table: await getTable(user.id, tableId) }
  })
}

export async function PATCH(request: Request, context: { params: Promise<{ tableId: string }> }) {
  return apiHandler(async () => {
    const user = await requireUser(request)
    const { tableId } = await routeParams(context)
    const input = await readJson(request, updateTableSchema)
    return { table: await updateTable(user.id, tableId, input) }
  })
}

export async function DELETE(request: Request, context: { params: Promise<{ tableId: string }> }) {
  return apiHandler(async () => {
    const user = await requireUser(request)
    const { tableId } = await routeParams(context)
    return { table: await deleteTable(user.id, tableId) }
  })
}
