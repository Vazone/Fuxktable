import jwt, { type JwtPayload, type SignOptions } from "jsonwebtoken"
import { getEnv } from "@/server/config/env"

export interface SessionPayload extends JwtPayload {
  sub: string
  email: string
}

export function signSession(payload: { userId: string; email: string }) {
  const options: SignOptions = {
    expiresIn: (process.env.JWT_EXPIRES_IN ?? "7d") as SignOptions["expiresIn"]
  }
  return jwt.sign(
    {
      sub: payload.userId,
      email: payload.email
    },
    getEnv("JWT_SECRET", "change_me_in_production"),
    options
  )
}

export function verifySession(token: string): SessionPayload {
  const decoded = jwt.verify(token, getEnv("JWT_SECRET", "change_me_in_production"))
  if (typeof decoded === "string" || !decoded.sub || typeof decoded.email !== "string") {
    throw new Error("Invalid session token")
  }
  return decoded as SessionPayload
}
