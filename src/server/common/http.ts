import { NextResponse } from "next/server"
import { ZodError } from "zod"
import { ApiError } from "@/server/common/errors"
import { logError, serializeError } from "@/server/common/logger"
import { observeHttpResponse, observeInternalError } from "@/server/common/metrics"

const DEFAULT_JSON_BODY_LIMIT_BYTES = 1024 * 1024
const RATE_LIMIT_BUCKET_CAP = 10000
const rateLimitBuckets = new Map<string, { count: number; resetAt: number }>()

export function json<T>(data: T, status = 200, init?: ResponseInit) {
  return NextResponse.json(data, init ? { ...init, status } : { status })
}

export async function apiHandler<T>(handler: () => Promise<T> | T) {
  const requestId = crypto.randomUUID()
  const startedAt = performance.now()
  let response: NextResponse
  try {
    const data = await handler()
    response = data instanceof NextResponse ? withRequestId(data, requestId) : json(data, 200, responseInitWithRequestId(requestId))
  } catch (error) {
    if (error instanceof ApiError) {
      response = json(
        {
          error: {
            code: error.code,
            message: error.message,
            details: error.details,
            requestId
          }
        },
        error.status,
        responseInitWithRequestId(requestId)
      )
    } else if (error instanceof ZodError) {
      response = json(
        {
          error: {
            code: "VALIDATION_ERROR",
            message: "Invalid request input",
            details: error.flatten(),
            requestId
          }
        },
        400,
        responseInitWithRequestId(requestId)
      )
    } else {
      observeInternalError()
      logError("api.internal_error", {
        requestId,
        error: serializeError(error)
      })
      const message = process.env.NODE_ENV === "production" ? "Internal server error" : String(error)
      response = json({ error: { code: "INTERNAL_ERROR", message, requestId } }, 500, responseInitWithRequestId(requestId))
    }
  }
  observeHttpResponse(response.status, performance.now() - startedAt)
  return response
}

export async function readJson<T>(request: Request, schema: { parse(input: unknown): T }) {
  const maxBytes = getJsonBodyLimitBytes()
  const contentLength = request.headers.get("content-length")
  if (contentLength && Number(contentLength) > maxBytes) {
    throw new ApiError(413, "PAYLOAD_TOO_LARGE", `JSON body exceeds ${formatBytes(maxBytes)}`)
  }

  const raw = await request.text()
  if (new TextEncoder().encode(raw).byteLength > maxBytes) {
    throw new ApiError(413, "PAYLOAD_TOO_LARGE", `JSON body exceeds ${formatBytes(maxBytes)}`)
  }

  let input: unknown = {}
  if (raw.trim().length > 0) {
    try {
      input = JSON.parse(raw)
    } catch {
      throw new ApiError(400, "BAD_REQUEST", "Malformed JSON body")
    }
  }
  return schema.parse(input)
}

export function getQueryNumber(url: URL, key: string, fallback: number, options?: { min?: number; max?: number }) {
  const raw = url.searchParams.get(key)
  const parsed = raw ? Number(raw) : fallback
  const safe = Number.isFinite(parsed) ? parsed : fallback
  const min = options?.min ?? Number.NEGATIVE_INFINITY
  const max = options?.max ?? Number.POSITIVE_INFINITY
  return Math.min(Math.max(safe, min), max)
}

export function getClientIp(request: Request) {
  const forwardedFor = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim()
  return (
    forwardedFor ||
    request.headers.get("cf-connecting-ip") ||
    request.headers.get("x-real-ip") ||
    "unknown"
  )
}

export function rateLimitKey(request: Request, scope: string) {
  return `${scope}:${getClientIp(request)}`
}

export function enforceRateLimit(input: { key: string; limit: number; windowMs: number; now?: number }) {
  const now = input.now ?? Date.now()
  pruneRateLimitBuckets(now)
  const current = rateLimitBuckets.get(input.key)
  if (!current || current.resetAt <= now) {
    rateLimitBuckets.set(input.key, { count: 1, resetAt: now + input.windowMs })
    return
  }

  if (current.count >= input.limit) {
    const retryAfterSeconds = Math.max(1, Math.ceil((current.resetAt - now) / 1000))
    throw new ApiError(429, "TOO_MANY_REQUESTS", "Too many requests, please retry later", {
      retryAfterSeconds
    })
  }

  current.count += 1
}

export function resetRateLimitsForTest() {
  rateLimitBuckets.clear()
}

function getJsonBodyLimitBytes() {
  const configured = Number(process.env.JSON_BODY_LIMIT_BYTES)
  return Number.isFinite(configured) && configured > 0 ? configured : DEFAULT_JSON_BODY_LIMIT_BYTES
}

function formatBytes(bytes: number) {
  if (bytes % (1024 * 1024) === 0) return `${bytes / (1024 * 1024)}MB`
  if (bytes % 1024 === 0) return `${bytes / 1024}KB`
  return `${bytes} bytes`
}

function pruneRateLimitBuckets(now: number) {
  if (rateLimitBuckets.size < RATE_LIMIT_BUCKET_CAP) return
  for (const [key, bucket] of rateLimitBuckets) {
    if (bucket.resetAt <= now) rateLimitBuckets.delete(key)
  }
  while (rateLimitBuckets.size > RATE_LIMIT_BUCKET_CAP) {
    const oldestKey = rateLimitBuckets.keys().next().value
    if (!oldestKey) return
    rateLimitBuckets.delete(oldestKey)
  }
}

function responseInitWithRequestId(requestId: string): ResponseInit {
  return { headers: { "x-request-id": requestId } }
}

function withRequestId(response: NextResponse, requestId: string) {
  response.headers.set("x-request-id", response.headers.get("x-request-id") ?? requestId)
  return response
}
