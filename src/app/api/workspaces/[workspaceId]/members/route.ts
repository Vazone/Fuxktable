import { requireUser } from "@/server/auth/session"
import { apiHandler, readJson } from "@/server/common/http"
import { routeParams } from "@/server/common/route-params"
import {
  addWorkspaceMember,
  addWorkspaceMemberSchema,
  removeWorkspaceMember,
  removeWorkspaceMemberSchema,
  transferWorkspaceOwner,
  transferWorkspaceOwnerSchema
} from "@/server/modules/workspaces/workspace.service"

export async function POST(request: Request, context: { params: Promise<{ workspaceId: string }> }) {
  return apiHandler(async () => {
    const user = await requireUser(request)
    const { workspaceId } = await routeParams(context)
    const input = await readJson(request, addWorkspaceMemberSchema)
    const result = await addWorkspaceMember(user.id, workspaceId, input)
    return result.kind === "member" ? { member: result.member } : { invitation: result.invitation }
  })
}

export async function PATCH(request: Request, context: { params: Promise<{ workspaceId: string }> }) {
  return apiHandler(async () => {
    const user = await requireUser(request)
    const { workspaceId } = await routeParams(context)
    const input = await readJson(request, transferWorkspaceOwnerSchema)
    return await transferWorkspaceOwner(user.id, workspaceId, input)
  })
}

export async function DELETE(request: Request, context: { params: Promise<{ workspaceId: string }> }) {
  return apiHandler(async () => {
    const user = await requireUser(request)
    const { workspaceId } = await routeParams(context)
    const input = await readJson(request, removeWorkspaceMemberSchema)
    return await removeWorkspaceMember(user.id, workspaceId, input)
  })
}
