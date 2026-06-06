import { ApiError } from "@/server/common/errors"

type MetricState = {
  startedAt: number
  httpRequestsByStatus: Map<number, number>
  httpDurationSecondsCount: number
  httpDurationSecondsSum: number
  internalErrors: number
}

const globalForMetrics = globalThis as typeof globalThis & {
  __fuxktableMetrics?: MetricState
}

function createMetricState(): MetricState {
  return {
    startedAt: Date.now(),
    httpRequestsByStatus: new Map(),
    httpDurationSecondsCount: 0,
    httpDurationSecondsSum: 0,
    internalErrors: 0
  }
}

const state = (globalForMetrics.__fuxktableMetrics ??= createMetricState())

export function metricStateForTest() {
  return state
}

export function observeHttpResponse(status: number, durationMs: number) {
  state.httpRequestsByStatus.set(status, (state.httpRequestsByStatus.get(status) ?? 0) + 1)
  state.httpDurationSecondsCount += 1
  state.httpDurationSecondsSum += Math.max(0, durationMs) / 1000
}

export function observeInternalError() {
  state.internalErrors += 1
}

export function resetMetricsForTest() {
  state.startedAt = Date.now()
  state.httpRequestsByStatus.clear()
  state.httpDurationSecondsCount = 0
  state.httpDurationSecondsSum = 0
  state.internalErrors = 0
}

export function renderPrometheusMetrics(now = Date.now()) {
  const lines = [
    "# HELP fuxktable_process_uptime_seconds Process uptime in seconds.",
    "# TYPE fuxktable_process_uptime_seconds gauge",
    `fuxktable_process_uptime_seconds ${Math.max(0, (now - state.startedAt) / 1000)}`,
    "# HELP fuxktable_http_requests_total HTTP responses counted by status code.",
    "# TYPE fuxktable_http_requests_total counter"
  ]

  for (const [status, count] of [...state.httpRequestsByStatus.entries()].sort(([a], [b]) => a - b)) {
    lines.push(`fuxktable_http_requests_total{status="${status}"} ${count}`)
  }

  lines.push(
    "# HELP fuxktable_http_request_duration_seconds HTTP request duration summary.",
    "# TYPE fuxktable_http_request_duration_seconds summary",
    `fuxktable_http_request_duration_seconds_count ${state.httpDurationSecondsCount}`,
    `fuxktable_http_request_duration_seconds_sum ${state.httpDurationSecondsSum.toFixed(6)}`,
    "# HELP fuxktable_http_internal_errors_total Unhandled API errors.",
    "# TYPE fuxktable_http_internal_errors_total counter",
    `fuxktable_http_internal_errors_total ${state.internalErrors}`
  )

  return `${lines.join("\n")}\n`
}

export function assertMetricsAccess(request: Request) {
  const token = process.env.METRICS_TOKEN
  if (!token) {
    if (process.env.NODE_ENV === "production") throw new ApiError(404, "NOT_FOUND", "Not found")
    return
  }

  const authorization = request.headers.get("authorization") ?? ""
  const expected = `Bearer ${token}`
  if (!constantTimeEquals(authorization, expected)) throw new ApiError(401, "UNAUTHORIZED", "Metrics token required")
}

function constantTimeEquals(left: string, right: string) {
  if (left.length !== right.length) return false
  let diff = 0
  for (let index = 0; index < left.length; index += 1) {
    diff |= left.charCodeAt(index) ^ right.charCodeAt(index)
  }
  return diff === 0
}
