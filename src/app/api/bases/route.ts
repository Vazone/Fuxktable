import { z } from "zod"
import { requireUser } from "@/server/auth/session"
import { apiHandler, readJson } from "@/server/common/http"
import { createBase, createBaseSchema, listBases } from "@/server/modules/bases/base.service"

export async function GET(request: Request) {
  return apiHandler(async () => {
    const user = await requireUser(request)
    const url = new URL(request.url)
    const workspaceId = z.string().min(1).parse(url.searchParams.get("workspaceId"))
    return { bases: await listBases(user.id, workspaceId) }
  })
}

export async function POST(request: Request) {
  return apiHandler(async () => {
    const user = await requireUser(request)
    const input = await readJson(request, createBaseSchema)
    return { base: await createBase(user.id, input) }
  })
}
