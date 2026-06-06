import { afterEach, describe, expect, it, vi } from "vitest"
import { z } from "zod"
import { ApiError } from "@/server/common/errors"
import { apiHandler, enforceRateLimit, readJson, resetRateLimitsForTest } from "@/server/common/http"
import { renderPrometheusMetrics, resetMetricsForTest } from "@/server/common/metrics"

const payloadSchema = z.object({
  values: z.record(z.unknown()).default({})
})

function jsonRequest(body?: string, headers?: HeadersInit) {
  return new Request("http://fuxktable.test/api", {
    method: "POST",
    headers,
    body
  })
}

describe("readJson", () => {
  afterEach(() => {
    delete process.env.JSON_BODY_LIMIT_BYTES
  })

  it("parses valid JSON and applies schema defaults for an empty body", async () => {
    await expect(readJson(jsonRequest(JSON.stringify({ values: { name: "Task A" } })), payloadSchema)).resolves.toEqual({
      values: { name: "Task A" }
    })
    await expect(readJson(jsonRequest(), payloadSchema)).resolves.toEqual({ values: {} })
  })

  it("rejects malformed JSON instead of silently treating it as an empty object", async () => {
    await expect(readJson(jsonRequest("{"), payloadSchema)).rejects.toMatchObject({
      status: 400,
      code: "BAD_REQUEST"
    } satisfies Partial<ApiError>)
  })

  it("rejects JSON bodies beyond the configured limit", async () => {
    process.env.JSON_BODY_LIMIT_BYTES = "8"

    await expect(readJson(jsonRequest("{\"values\":{}}"), payloadSchema)).rejects.toMatchObject({
      status: 413,
      code: "PAYLOAD_TOO_LARGE"
    } satisfies Partial<ApiError>)
  })
})

describe("enforceRateLimit", () => {
  afterEach(() => {
    resetRateLimitsForTest()
  })

  it("blocks requests after the configured window budget is exhausted", () => {
    enforceRateLimit({ key: "test:client", limit: 2, windowMs: 1000, now: 1000 })
    enforceRateLimit({ key: "test:client", limit: 2, windowMs: 1000, now: 1100 })

    expect(() => enforceRateLimit({ key: "test:client", limit: 2, windowMs: 1000, now: 1200 })).toThrow(ApiError)
    expect(() => enforceRateLimit({ key: "test:client", limit: 2, windowMs: 1000, now: 2101 })).not.toThrow()
  })
})

describe("apiHandler", () => {
  const originalEnv = { ...process.env }

  afterEach(() => {
    process.env = { ...originalEnv }
    vi.restoreAllMocks()
    resetMetricsForTest()
  })

  it("adds a request id header to successful responses", async () => {
    const response = await apiHandler(() => ({ status: "ok" }))

    expect(response.headers.get("x-request-id")).toMatch(/[0-9a-f-]{36}/)
    await expect(response.json()).resolves.toEqual({ status: "ok" })
  })

  it("hides production internal errors and logs them with the same request id", async () => {
    process.env.NODE_ENV = "production"
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined)

    const response = await apiHandler(() => {
      throw new Error("database exploded")
    })
    const body = await response.json()
    const requestId = response.headers.get("x-request-id")

    expect(response.status).toBe(500)
    expect(body).toEqual({
      error: {
        code: "INTERNAL_ERROR",
        message: "Internal server error",
        requestId
      }
    })
    expect(errorSpy).toHaveBeenCalledTimes(1)
    const logEntry = JSON.parse(String(errorSpy.mock.calls[0]?.[0]))
    expect(logEntry).toMatchObject({
      level: "error",
      event: "api.internal_error",
      requestId
    })
    expect(logEntry.error).toMatchObject({
      name: "Error",
      message: "database exploded"
    })
    expect(logEntry.error.stack).toBeUndefined()
  })

  it("records response status metrics", async () => {
    await apiHandler(() => ({ status: "ok" }))

    expect(renderPrometheusMetrics()).toContain("fuxktable_http_requests_total{status=\"200\"} 1")
  })
})
