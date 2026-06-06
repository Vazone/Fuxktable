import { describe, expect, it } from "vitest"
import { validateRuntimeEnvValues } from "@/server/config/env"

const baseEnv = {
  DATABASE_URL: "postgresql://app_user:app_password@localhost:5432/app_db",
  JWT_SECRET: "a_secure_jwt_secret_with_more_than_32_chars"
}

describe("validateRuntimeEnvValues", () => {
  it("allows local development defaults", () => {
    expect(
      validateRuntimeEnvValues({
        ...baseEnv,
        NODE_ENV: "development",
        APP_URL: "http://localhost:3000",
        JWT_SECRET: "change_me_in_production",
        SESSION_COOKIE_SECURE: "false"
      }).ok
    ).toBe(true)
  })

  it("rejects production placeholder secrets", () => {
    const result = validateRuntimeEnvValues({
      ...baseEnv,
      NODE_ENV: "production",
      APP_URL: "https://fuxktable.example.com",
      JWT_SECRET: "replace_with_a_long_random_secret"
    })

    expect(result.ok).toBe(false)
    expect(result.weakSecrets).toBe(true)
    expect(result.problems).toContain("JWT_SECRET is too weak or still uses a placeholder value for production")
  })

  it("requires a production APP_URL and enforces https for public origins", () => {
    const missingUrl = validateRuntimeEnvValues({
      ...baseEnv,
      NODE_ENV: "production"
    })
    expect(missingUrl.ok).toBe(false)
    expect(missingUrl.missing).toContain("APP_URL")

    const insecureUrl = validateRuntimeEnvValues({
      ...baseEnv,
      NODE_ENV: "production",
      APP_URL: "http://fuxktable.example.com"
    })
    expect(insecureUrl.ok).toBe(false)
    expect(insecureUrl.problems).toContain("Production APP_URL must use https unless it points to localhost")
  })

  it("catches secure-cookie and body-limit misconfigurations", () => {
    const result = validateRuntimeEnvValues({
      ...baseEnv,
      NODE_ENV: "production",
      APP_URL: "https://fuxktable.example.com",
      SESSION_COOKIE_SECURE: "false",
      JSON_BODY_LIMIT_BYTES: "-1"
    })

    expect(result.ok).toBe(false)
    expect(result.problems).toContain("SESSION_COOKIE_SECURE=false is unsafe when production APP_URL uses https")
    expect(result.problems).toContain("JSON_BODY_LIMIT_BYTES must be a positive integer when configured")
  })

  it("reports invalid CORS origins", () => {
    const result = validateRuntimeEnvValues({
      ...baseEnv,
      NODE_ENV: "production",
      APP_URL: "https://fuxktable.example.com",
      CORS_ORIGINS: "https://fuxktable.example.com,not-a-url"
    })

    expect(result.ok).toBe(false)
    expect(result.problems).toContain("CORS_ORIGINS contains an invalid origin: not-a-url")
  })
})
