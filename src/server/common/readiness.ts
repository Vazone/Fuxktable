import type { validateRuntimeEnvValues } from "@/server/config/env"

type RuntimeEnvStatus = ReturnType<typeof validateRuntimeEnvValues>

type ReadyPayloadInput = {
  env: RuntimeEnvStatus
  request: Request
  version: string
}

export function buildReadyPayload({ env, request, version }: ReadyPayloadInput) {
  const payload: {
    status: "ok" | "degraded"
    version: string
    database: "ok"
    storage: string
    redis: "configured" | "not_configured"
    env?: RuntimeEnvStatus
  } = {
    status: env.ok ? "ok" : "degraded",
    version,
    database: "ok",
    storage: env.storageDriver,
    redis: env.redisConfigured ? "configured" : "not_configured"
  }

  if (shouldExposeReadyDetails(request)) payload.env = env
  return payload
}

export function shouldExposeReadyDetails(request: Request) {
  if (process.env.NODE_ENV !== "production") return true
  const token = process.env.READINESS_TOKEN
  if (!token) return false
  return constantTimeEquals(request.headers.get("authorization") ?? "", `Bearer ${token}`)
}

function constantTimeEquals(left: string, right: string) {
  if (left.length !== right.length) return false
  let diff = 0
  for (let index = 0; index < left.length; index += 1) {
    diff |= left.charCodeAt(index) ^ right.charCodeAt(index)
  }
  return diff === 0
}
