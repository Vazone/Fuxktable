import { requireUser } from "@/server/auth/session"
import { apiHandler } from "@/server/common/http"
import { getMe } from "@/server/modules/auth/auth.service"

export async function GET(request: Request) {
  return apiHandler(async () => {
    const user = await requireUser(request)
    return { user: await getMe(user.id) }
  })
}
