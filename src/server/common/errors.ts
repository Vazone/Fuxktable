export type ErrorCode =
  | "BAD_REQUEST"
  | "UNAUTHORIZED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "CONFLICT"
  | "PAYLOAD_TOO_LARGE"
  | "TOO_MANY_REQUESTS"
  | "VALIDATION_ERROR"
  | "INTERNAL_ERROR"

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: ErrorCode,
    message: string,
    public readonly details?: unknown
  ) {
    super(message)
  }
}

export function badRequest(message: string, details?: unknown) {
  return new ApiError(400, "BAD_REQUEST", message, details)
}

export function unauthorized(message = "Authentication required") {
  return new ApiError(401, "UNAUTHORIZED", message)
}

export function forbidden(message = "Permission denied") {
  return new ApiError(403, "FORBIDDEN", message)
}

export function notFound(message = "Resource not found") {
  return new ApiError(404, "NOT_FOUND", message)
}

export function conflict(message: string) {
  return new ApiError(409, "CONFLICT", message)
}
