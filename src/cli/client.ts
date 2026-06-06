import { readSession, writeSession, type CliSession } from "./session"

export interface CliUser {
  id: string
  email: string
  name: string
}

export class CliError extends Error {
  constructor(
    message: string,
    public readonly status?: number,
    public readonly payload?: unknown
  ) {
    super(message)
  }
}

export class CliClient {
  private session: CliSession | null = null
  private lastSetCookie: string | undefined

  constructor(
    private readonly baseUrl: string,
    private readonly sessionFile: string
  ) {}

  get lastCookie() {
    return this.lastSetCookie
  }

  async loadSession() {
    this.session = await readSession(this.sessionFile)
    return this.session
  }

  async saveAuth(cookie: string | undefined, user: CliUser) {
    if (!cookie) throw new CliError("Auth response did not include a session cookie")
    this.session = {
      baseUrl: this.baseUrl,
      cookie,
      user,
      updatedAt: new Date().toISOString()
    }
    await writeSession(this.session, this.sessionFile)
  }

  async request<T>(method: string, requestPath: string, body?: unknown, options?: { raw?: false }): Promise<T>
  async request(method: string, requestPath: string, body: unknown, options: { raw: true }): Promise<{ text: string; response: Response }>
  async request<T>(method: string, requestPath: string, body?: unknown, options?: { raw?: boolean }) {
    if (!this.session) await this.loadSession()

    const headers = new Headers()
    let requestBody: BodyInit | undefined
    if (body instanceof FormData) {
      requestBody = body
    } else if (body !== undefined) {
      headers.set("content-type", "application/json")
      requestBody = JSON.stringify(body)
    }
    if (this.session?.cookie) headers.set("cookie", this.session.cookie)

    const response = await fetch(new URL(requestPath, this.baseUrl), {
      method,
      headers,
      body: requestBody
    })
    const setCookie = response.headers.get("set-cookie")
    this.lastSetCookie = setCookie?.split(";")[0]

    const contentType = response.headers.get("content-type") ?? ""
    const text = await response.text()
    const payload = contentType.includes("application/json") && text ? JSON.parse(text) : text
    if (!response.ok) {
      throw new CliError(`${method} ${requestPath} failed`, response.status, payload)
    }

    if (this.lastSetCookie && this.session) {
      this.session.cookie = this.lastSetCookie
      this.session.updatedAt = new Date().toISOString()
      await writeSession(this.session, this.sessionFile)
    }

    if (options?.raw) return { text, response }
    return payload as T
  }

  async requestBinary(method: string, requestPath: string) {
    if (!this.session) await this.loadSession()

    const headers = new Headers()
    if (this.session?.cookie) headers.set("cookie", this.session.cookie)

    const response = await fetch(new URL(requestPath, this.baseUrl), {
      method,
      headers
    })
    const setCookie = response.headers.get("set-cookie")
    this.lastSetCookie = setCookie?.split(";")[0]

    const buffer = Buffer.from(await response.arrayBuffer())
    if (!response.ok) {
      const contentType = response.headers.get("content-type") ?? ""
      const text = buffer.toString("utf8")
      const payload = contentType.includes("application/json") && text ? JSON.parse(text) : text
      throw new CliError(`${method} ${requestPath} failed`, response.status, payload)
    }

    if (this.lastSetCookie && this.session) {
      this.session.cookie = this.lastSetCookie
      this.session.updatedAt = new Date().toISOString()
      await writeSession(this.session, this.sessionFile)
    }

    return { buffer, response }
  }
}
