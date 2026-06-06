import { apiHandler, json } from "@/server/common/http"
import { clearSessionCookie } from "@/server/auth/session"

export async function POST() {
  return apiHandler(async () => {
    const response = json({ ok: true })
    clearSessionCookie(response)
    return response
  })
}
