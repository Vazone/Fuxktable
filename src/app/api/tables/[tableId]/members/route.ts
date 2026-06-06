import { requireUser } from "@/server/auth/session"
import { apiHandler, readJson } from "@/server/common/http"
import { routeParams } from "@/server/common/route-params"
import { removeTableMember, removeTableMemberSchema, upsertTableMember, upsertTableMemberSchema } from "@/server/modules/tables/table-permissions"

export async function POST(request: Request, context: { params: Promise<{ tableId: string }> }) {
  return apiHandler(async () => {
    const user = await requireUser(request)
    const { tableId } = await routeParams(context)
    const input = await readJson(request, upsertTableMemberSchema)
    return { member: await upsertTableMember(user.id, tableId, input) }
  })
}

export async function DELETE(request: Request, context: { params: Promise<{ tableId: string }> }) {
  return apiHandler(async () => {
    const user = await requireUser(request)
    const { tableId } = await routeParams(context)
    const input = await readJson(request, removeTableMemberSchema)
    return await removeTableMember(user.id, tableId, input)
  })
}
