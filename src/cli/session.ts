import fs from "node:fs/promises"
import path from "node:path"
import { APP_SLUG } from "../lib/brand"

export interface CliSession {
  baseUrl: string
  cookie?: string
  user?: {
    id: string
    email: string
    name: string
  }
  updatedAt: string
}

export function defaultSessionFile() {
  return process.env.FUXKTABLE_SESSION_FILE ?? path.resolve(process.cwd(), `.${APP_SLUG}`, "session.json")
}

export async function readSession(sessionFile = defaultSessionFile()): Promise<CliSession | null> {
  try {
    return JSON.parse(await fs.readFile(sessionFile, "utf8")) as CliSession
  } catch {
    return null
  }
}

export async function writeSession(session: CliSession, sessionFile = defaultSessionFile()) {
  await fs.mkdir(path.dirname(sessionFile), { recursive: true })
  await fs.writeFile(sessionFile, `${JSON.stringify(session, null, 2)}\n`)
}

export async function clearSession(sessionFile = defaultSessionFile()) {
  await fs.rm(sessionFile, { force: true })
}
