import { requireUser } from "@/server/auth/session"
import { apiHandler } from "@/server/common/http"
import { routeParams } from "@/server/common/route-params"
import { installSolutionTemplate } from "@/server/modules/templates/solution-templates"

export async function POST(request: Request, context: { params: Promise<{ workspaceId: string; templateId: string }> }) {
  return apiHandler(async () => {
    const user = await requireUser(request)
    const { workspaceId, templateId } = await routeParams(context)
    return { installation: await installSolutionTemplate(user.id, workspaceId, templateId) }
  })
}
