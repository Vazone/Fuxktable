import { afterEach, describe, expect, it } from "vitest"
import { buildReadyPayload, shouldExposeReadyDetails } from "@/server/common/readiness"
import { validateRuntimeEnvValues } from "@/server/config/env"

const originalEnv = { ...process.env }

function readyRequest(token?: string) {
  return new Request("http://fuxktable.test/api/ready", {
    headers: token ? { authorization: `Bearer ${token}` } : undefined
  })
}

function envStatus(ok = true) {
  return validateRuntimeEnvValues({
    NODE_ENV: "production",
    APP_URL: "https://fuxktable.example.com",
    DATABASE_URL: "postgresql://app_user:app_password@localhost:5432/app_db",
    JWT_SECRET: ok ? "a_secure_jwt_secret_with_more_than_32_chars" : "replace_with_a_long_random_secret",
    STORAGE_DRIVER: "local"
  })
}

describe("readiness payload", () => {
  afterEach(() => {
    process.env = { ...originalEnv }
  })

  it("shows details in development", () => {
    process.env.NODE_ENV = "development"

    expect(shouldExposeReadyDetails(readyRequest())).toBe(true)
    expect(buildReadyPayload({ env: envStatus(), request: readyRequest(), version: "0.1.0" }).env).toBeDefined()
  })

  it("hides environment details in production without a matching token", () => {
    process.env.NODE_ENV = "production"
    process.env.READINESS_TOKEN = "ready-secret"

    expect(shouldExposeReadyDetails(readyRequest("wrong-secret"))).toBe(false)
    expect(buildReadyPayload({ env: envStatus(false), request: readyRequest("wrong-secret"), version: "0.1.0" })).toEqual({
      status: "degraded",
      version: "0.1.0",
      database: "ok",
      storage: "local",
      redis: "not_configured"
    })
  })

  it("shows production details with the readiness token", () => {
    process.env.NODE_ENV = "production"
    process.env.READINESS_TOKEN = "ready-secret"

    const payload = buildReadyPayload({ env: envStatus(false), request: readyRequest("ready-secret"), version: "0.1.0" })

    expect(payload.status).toBe("degraded")
    expect(payload.env?.problems).toContain("JWT_SECRET is too weak or still uses a placeholder value for production")
  })
})
