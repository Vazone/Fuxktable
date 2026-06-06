import { afterEach, describe, expect, it } from "vitest"
import { shouldUseSecureSessionCookie } from "@/server/auth/session"

const originalEnv = { ...process.env }

describe("shouldUseSecureSessionCookie", () => {
  afterEach(() => {
    process.env = { ...originalEnv }
  })

  it("uses APP_URL protocol by default so local HTTP standalone login works", () => {
    process.env.NODE_ENV = "production"
    process.env.APP_URL = "http://localhost:3000"
    delete process.env.SESSION_COOKIE_SECURE

    expect(shouldUseSecureSessionCookie()).toBe(false)

    process.env.APP_URL = "https://fuxktable.example.com"
    expect(shouldUseSecureSessionCookie()).toBe(true)
  })

  it("allows explicit override for reverse proxy deployments", () => {
    process.env.APP_URL = "http://localhost:3000"
    process.env.SESSION_COOKIE_SECURE = "true"
    expect(shouldUseSecureSessionCookie()).toBe(true)

    process.env.APP_URL = "https://fuxktable.example.com"
    process.env.SESSION_COOKIE_SECURE = "false"
    expect(shouldUseSecureSessionCookie()).toBe(false)
  })
})
