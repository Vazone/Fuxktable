import { requireUser } from "@/server/auth/session"
import { apiHandler, readJson } from "@/server/common/http"
import { routeParams } from "@/server/common/route-params"
import { createApp, createAppSchema, listWorkspaceApps } from "@/server/modules/apps/app.service"

export async function GET(request: Request, context: { params: Promise<{ workspaceId: string }> }) {
  return apiHandler(async () => {
    const user = await requireUser(request)
    const { workspaceId } = await routeParams(context)
    return await listWorkspaceApps(user.id, workspaceId)
  })
}

export async function POST(request: Request, context: { params: Promise<{ workspaceId: string }> }) {
  return apiHandler(async () => {
    const user = await requireUser(request)
    const { workspaceId } = await routeParams(context)
    const input = await readJson(request, createAppSchema.omit({ workspaceId: true }))
    return { app: await createApp(user.id, { ...input, workspaceId }) }
  })
}
