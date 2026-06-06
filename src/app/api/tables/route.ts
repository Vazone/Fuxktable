import { requireUser } from "@/server/auth/session"
import { apiHandler, readJson } from "@/server/common/http"
import { createTable, createTableSchema } from "@/server/modules/tables/table.service"

export async function POST(request: Request) {
  return apiHandler(async () => {
    const user = await requireUser(request)
    const input = await readJson(request, createTableSchema)
    return { table: await createTable(user.id, input) }
  })
}
