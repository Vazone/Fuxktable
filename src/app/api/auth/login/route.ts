import { apiHandler, enforceRateLimit, json, rateLimitKey, readJson } from "@/server/common/http"
import { login, loginSchema } from "@/server/modules/auth/auth.service"
import { setSessionCookie } from "@/server/auth/session"

export async function POST(request: Request) {
  return apiHandler(async () => {
    enforceRateLimit({ key: rateLimitKey(request, "auth.login"), limit: 60, windowMs: 10 * 60 * 1000 })
    const input = await readJson(request, loginSchema)
    const result = await login(input)
    const response = json({ user: result.user })
    setSessionCookie(response, result.token)
    return response
  })
}
