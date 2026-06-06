import { apiHandler } from "@/server/common/http"

export const dynamic = "force-dynamic"

export async function GET() {
  return apiHandler(async () => ({
    status: "ok",
    version: "0.1.0",
    redis: process.env.REDIS_URL ? "configured" : "not_configured"
  }))
}
