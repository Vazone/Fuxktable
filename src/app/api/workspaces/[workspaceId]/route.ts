import { requireUser } from "@/server/auth/session"
import { apiHandler, readJson } from "@/server/common/http"
import { routeParams } from "@/server/common/route-params"
import { deleteWorkspace, getWorkspace, updateWorkspace, updateWorkspaceSchema } from "@/server/modules/workspaces/workspace.service"

export async function GET(request: Request, context: { params: Promise<{ workspaceId: string }> }) {
  return apiHandler(async () => {
    const user = await requireUser(request)
    const { workspaceId } = await routeParams(context)
    return { workspace: await getWorkspace(user.id, workspaceId) }
  })
}

export async function PATCH(request: Request, context: { params: Promise<{ workspaceId: string }> }) {
  return apiHandler(async () => {
    const user = await requireUser(request)
    const { workspaceId } = await routeParams(context)
    const input = await readJson(request, updateWorkspaceSchema)
    return { workspace: await updateWorkspace(user.id, workspaceId, input) }
  })
}

export async function DELETE(request: Request, context: { params: Promise<{ workspaceId: string }> }) {
  return apiHandler(async () => {
    const user = await requireUser(request)
    const { workspaceId } = await routeParams(context)
    return { workspace: await deleteWorkspace(user.id, workspaceId) }
  })
}
