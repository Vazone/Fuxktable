import { requireUser } from "@/server/auth/session"
import { apiHandler, readJson } from "@/server/common/http"
import { routeParams } from "@/server/common/route-params"
import { requirePermission } from "@/server/permissions/policy"
import { applyPermissionTemplate, listPermissionTemplates, permissionTemplateSchema, previewPermissionTemplate } from "@/server/modules/permissions/permission-templates"

export async function GET(request: Request, context: { params: Promise<{ workspaceId: string }> }) {
  return apiHandler(async () => {
    const user = await requireUser(request)
    const { workspaceId } = await routeParams(context)
    await requirePermission(user.id, workspaceId, "manage")
    return listPermissionTemplates()
  })
}

export async function POST(request: Request, context: { params: Promise<{ workspaceId: string }> }) {
  return apiHandler(async () => {
    const user = await requireUser(request)
    const { workspaceId } = await routeParams(context)
    const input = await readJson(request, permissionTemplateSchema)
    return input.dryRun ? await previewPermissionTemplate(user.id, workspaceId, input) : await applyPermissionTemplate(user.id, workspaceId, input)
  })
}
