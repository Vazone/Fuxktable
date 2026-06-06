import { apiHandler } from "@/server/common/http"
import { listSolutionTemplates } from "@/server/modules/templates/solution-templates"

export async function GET() {
  return apiHandler(async () => ({
    templates: listSolutionTemplates()
  }))
}
