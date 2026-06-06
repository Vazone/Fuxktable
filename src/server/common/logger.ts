type LogLevel = "debug" | "info" | "warn" | "error"

type LogFields = Record<string, unknown>

const levelRank: Record<LogLevel, number> = {
  debug: 0,
  info: 1,
  warn: 2,
  error: 3
}

function configuredLevel(): LogLevel {
  const value = process.env.LOG_LEVEL?.toLowerCase()
  if (value === "debug" || value === "info" || value === "warn" || value === "error") return value
  return "info"
}

function shouldLog(level: LogLevel) {
  return levelRank[level] >= levelRank[configuredLevel()]
}

export function serializeError(error: unknown) {
  if (error instanceof Error) {
    return {
      name: error.name,
      message: error.message,
      stack: process.env.NODE_ENV === "production" ? undefined : error.stack
    }
  }
  return { message: String(error) }
}

export function log(level: LogLevel, event: string, fields: LogFields = {}) {
  if (!shouldLog(level)) return
  const entry = {
    level,
    event,
    timestamp: new Date().toISOString(),
    ...fields
  }
  const line = JSON.stringify(entry)
  if (level === "error") console.error(line)
  else if (level === "warn") console.warn(line)
  else console.log(line)
}

export function logError(event: string, fields: LogFields = {}) {
  log("error", event, fields)
}
