import { NextResponse } from "next/server"
import { prisma } from "@/server/db/prisma"
import { unauthorized } from "@/server/common/errors"
import { signSession, verifySession } from "@/server/auth/jwt"
import { APP_SLUG } from "@/lib/brand"

export const sessionCookieName = process.env.SESSION_COOKIE_NAME ?? `${APP_SLUG}_session`

export function shouldUseSecureSessionCookie() {
  const explicit = process.env.SESSION_COOKIE_SECURE
  if (explicit) return ["1", "true", "yes"].includes(explicit.toLowerCase())
  const appUrl = process.env.APP_URL
  if (appUrl) return appUrl.toLowerCase().startsWith("https://")
  return process.env.NODE_ENV === "production"
}

function parseCookieHeader(header: string | null) {
  const cookies = new Map<string, string>()
  if (!header) return cookies
  for (const part of header.split(";")) {
    const [key, ...value] = part.trim().split("=")
    if (key) cookies.set(key, decodeURIComponent(value.join("=")))
  }
  return cookies
}

export function createSessionToken(user: { id: string; email: string }) {
  return signSession({ userId: user.id, email: user.email })
}

export function setSessionCookie(response: NextResponse, token: string) {
  response.cookies.set(sessionCookieName, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: shouldUseSecureSessionCookie(),
    path: "/",
    maxAge: 60 * 60 * 24 * 7
  })
}

export function clearSessionCookie(response: NextResponse) {
  response.cookies.set(sessionCookieName, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: shouldUseSecureSessionCookie(),
    path: "/",
    maxAge: 0
  })
}

export async function getCurrentUser(request: Request) {
  const cookies = parseCookieHeader(request.headers.get("cookie"))
  const token = cookies.get(sessionCookieName)
  if (!token) return null
  try {
    const payload = verifySession(token)
    return prisma.user.findUnique({
      where: { id: payload.sub },
      select: { id: true, email: true, name: true, avatarUrl: true, createdAt: true }
    })
  } catch {
    return null
  }
}

export async function requireUser(request: Request) {
  const user = await getCurrentUser(request)
  if (!user) throw unauthorized()
  return user
}
