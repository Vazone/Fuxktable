import { afterEach, describe, expect, it } from "vitest"
import { ApiError } from "@/server/common/errors"
import { assertMetricsAccess, metricStateForTest, observeHttpResponse, observeInternalError, renderPrometheusMetrics, resetMetricsForTest } from "@/server/common/metrics"

const originalEnv = { ...process.env }

function metricsRequest(token?: string) {
  return new Request("http://fuxktable.test/api/metrics", {
    headers: token ? { authorization: `Bearer ${token}` } : undefined
  })
}

describe("metrics", () => {
  afterEach(() => {
    process.env = { ...originalEnv }
    resetMetricsForTest()
  })

  it("renders prometheus text without sensitive labels", () => {
    observeHttpResponse(200, 25)
    observeHttpResponse(500, 100)
    observeInternalError()

    const text = renderPrometheusMetrics(Date.now() + 1000)

    expect(text).toContain("fuxktable_http_requests_total{status=\"200\"} 1")
    expect(text).toContain("fuxktable_http_requests_total{status=\"500\"} 1")
    expect(text).toContain("fuxktable_http_request_duration_seconds_count 2")
    expect(text).toContain("fuxktable_http_request_duration_seconds_sum 0.125000")
    expect(text).toContain("fuxktable_http_internal_errors_total 1")
    expect(text).not.toContain("authorization")
  })

  it("stores metrics state on globalThis so route chunks can share counters", () => {
    const globalMetrics = (globalThis as typeof globalThis & { __fuxktableMetrics?: unknown }).__fuxktableMetrics

    expect(globalMetrics).toBe(metricStateForTest())
  })

  it("allows local metrics without a token but disables tokenless production metrics", () => {
    delete process.env.METRICS_TOKEN
    process.env.NODE_ENV = "development"
    expect(() => assertMetricsAccess(metricsRequest())).not.toThrow()

    process.env.NODE_ENV = "production"
    expect(() => assertMetricsAccess(metricsRequest())).toThrow(ApiError)
    expect(() => assertMetricsAccess(metricsRequest())).toThrow("Not found")
  })

  it("requires the configured metrics bearer token", () => {
    process.env.METRICS_TOKEN = "secret-token"

    expect(() => assertMetricsAccess(metricsRequest("wrong-token"))).toThrow(ApiError)
    expect(() => assertMetricsAccess(metricsRequest("secret-token"))).not.toThrow()
  })
})
