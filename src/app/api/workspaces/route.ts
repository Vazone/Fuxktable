import { requireUser } from "@/server/auth/session"
import { apiHandler, readJson } from "@/server/common/http"
import { createWorkspace, createWorkspaceSchema, listWorkspaces } from "@/server/modules/workspaces/workspace.service"

export async function GET(request: Request) {
  return apiHandler(async () => {
    const user = await requireUser(request)
    return { workspaces: await listWorkspaces(user.id) }
  })
}

export async function POST(request: Request) {
  return apiHandler(async () => {
    const user = await requireUser(request)
    const input = await readJson(request, createWorkspaceSchema)
    return { workspace: await createWorkspace(user.id, input) }
  })
}
