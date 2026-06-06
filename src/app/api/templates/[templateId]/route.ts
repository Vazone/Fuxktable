import { apiHandler } from "@/server/common/http"
import { routeParams } from "@/server/common/route-params"
import { getSolutionTemplate } from "@/server/modules/templates/solution-templates"

export async function GET(_request: Request, context: { params: Promise<{ templateId: string }> }) {
  return apiHandler(async () => {
    const { templateId } = await routeParams(context)
    return { template: getSolutionTemplate(templateId) }
  })
}
