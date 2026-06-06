const requiredRuntime = ["DATABASE_URL", "JWT_SECRET"] as const
const requiredProduction = ["APP_URL"] as const

type RuntimeEnv = Record<string, string | undefined>

const weakSecretMarkers = ["change_me", "replace_with", "changeme", "please_change", "your-domain"]

export function getEnv(name: string, fallback?: string): string {
  const value = process.env[name] ?? fallback
  if (!value) {
    throw new Error(`Missing environment variable: ${name}`)
  }
  return value
}

export function getOptionalEnv(name: string): string | undefined {
  const value = process.env[name]
  return value && value.length > 0 ? value : undefined
}

function envValue(env: RuntimeEnv, name: string) {
  const value = env[name]
  return value && value.trim().length > 0 ? value.trim() : undefined
}

function parseUrl(value: string | undefined) {
  if (!value) return null
  try {
    return new URL(value)
  } catch {
    return null
  }
}

function isLocalUrl(url: URL) {
  return url.hostname === "localhost" || url.hostname === "127.0.0.1" || url.hostname === "::1"
}

function isWeakJwtSecret(secret: string | undefined, production: boolean) {
  if (!production || !secret) return false
  const normalized = secret.toLowerCase()
  return secret.length < 32 || weakSecretMarkers.some((marker) => normalized.includes(marker))
}

function booleanEnv(value: string | undefined) {
  if (!value) return undefined
  const normalized = value.trim().toLowerCase()
  if (["1", "true", "yes"].includes(normalized)) return true
  if (["0", "false", "no"].includes(normalized)) return false
  return undefined
}

function validateJsonBodyLimit(value: string | undefined, warnings: string[], problems: string[]) {
  if (!value) return
  const bytes = Number(value)
  if (!Number.isInteger(bytes) || bytes <= 0) {
    problems.push("JSON_BODY_LIMIT_BYTES must be a positive integer when configured")
    return
  }
  if (bytes > 10 * 1024 * 1024) warnings.push("JSON_BODY_LIMIT_BYTES is larger than 10MB; confirm this is intentional before production rollout")
}

function validateOriginList(name: string, value: string | undefined, problems: string[]) {
  if (!value) return
  for (const origin of value.split(",").map((item) => item.trim()).filter(Boolean)) {
    if (!parseUrl(origin)) problems.push(`${name} contains an invalid origin: ${origin}`)
  }
}

export function validateRuntimeEnvValues(env: RuntimeEnv = process.env) {
  const production = envValue(env, "NODE_ENV") === "production"
  const required = production ? [...requiredRuntime, ...requiredProduction] : requiredRuntime
  const missing = required.filter((key) => !envValue(env, key))
  const problems: string[] = missing.map((key) => `Missing environment variable: ${key}`)
  const warnings: string[] = []

  const appUrl = parseUrl(envValue(env, "APP_URL"))
  const publicUploadUrl = parseUrl(envValue(env, "PUBLIC_UPLOAD_BASE_URL"))
  const jwtSecret = envValue(env, "JWT_SECRET")
  const secureCookie = booleanEnv(envValue(env, "SESSION_COOKIE_SECURE"))

  if (production && envValue(env, "APP_URL") && !appUrl) problems.push("APP_URL must be an absolute URL")
  if (production && appUrl && appUrl.protocol !== "https:" && !isLocalUrl(appUrl)) problems.push("Production APP_URL must use https unless it points to localhost")
  if (production && appUrl?.protocol === "https:" && secureCookie === false) problems.push("SESSION_COOKIE_SECURE=false is unsafe when production APP_URL uses https")
  if (production && appUrl && appUrl.protocol !== "https:" && secureCookie === true) warnings.push("SESSION_COOKIE_SECURE=true with a non-https APP_URL can prevent browser login cookies from being set")

  if (isWeakJwtSecret(jwtSecret, production)) problems.push("JWT_SECRET is too weak or still uses a placeholder value for production")
  if (production && envValue(env, "PUBLIC_UPLOAD_BASE_URL") && !publicUploadUrl) problems.push("PUBLIC_UPLOAD_BASE_URL must be an absolute URL when configured")
  if (production && publicUploadUrl && publicUploadUrl.protocol !== "https:" && !isLocalUrl(publicUploadUrl)) warnings.push("PUBLIC_UPLOAD_BASE_URL should use https in production")

  validateJsonBodyLimit(envValue(env, "JSON_BODY_LIMIT_BYTES"), warnings, problems)
  validateOriginList("CORS_ORIGINS", envValue(env, "CORS_ORIGINS"), problems)

  return {
    ok: problems.length === 0,
    production,
    missing,
    weakSecrets: isWeakJwtSecret(jwtSecret, production),
    problems,
    warnings,
    redisConfigured: Boolean(envValue(env, "REDIS_URL")),
    storageDriver: envValue(env, "STORAGE_DRIVER") ?? "local"
  }
}

export function validateRuntimeEnv() {
  return validateRuntimeEnvValues(process.env)
}
