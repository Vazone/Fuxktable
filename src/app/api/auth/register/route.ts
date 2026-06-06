import { apiHandler, enforceRateLimit, json, rateLimitKey, readJson } from "@/server/common/http"
import { register, registerSchema } from "@/server/modules/auth/auth.service"
import { setSessionCookie } from "@/server/auth/session"

export async function POST(request: Request) {
  return apiHandler(async () => {
    enforceRateLimit({ key: rateLimitKey(request, "auth.register"), limit: 50, windowMs: 60 * 60 * 1000 })
    const input = await readJson(request, registerSchema)
    const result = await register(input)
    const response = json({ user: result.user }, 201)
    setSessionCookie(response, result.token)
    return response
  })
}
