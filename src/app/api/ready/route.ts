import { prisma } from "@/server/db/prisma"
import { apiHandler } from "@/server/common/http"
import { buildReadyPayload } from "@/server/common/readiness"
import { validateRuntimeEnv } from "@/server/config/env"

export const dynamic = "force-dynamic"

export async function GET(request: Request) {
  return apiHandler(async () => {
    const env = validateRuntimeEnv()
    await prisma.$queryRaw`SELECT 1`
    return buildReadyPayload({ env, request, version: "0.1.0" })
  })
}
