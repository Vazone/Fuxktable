import { requireUser } from "@/server/auth/session"
import { apiHandler, readJson } from "@/server/common/http"
import { routeParams } from "@/server/common/route-params"
import { createAutomationRuleSchema } from "@/server/common/schemas"
import { createAutomationRule, listTableAutomations } from "@/server/modules/automations/automation.service"

export async function GET(request: Request, context: { params: Promise<{ tableId: string }> }) {
  return apiHandler(async () => {
    const user = await requireUser(request)
    const { tableId } = await routeParams(context)
    return await listTableAutomations(user.id, tableId)
  })
}

export async function POST(request: Request, context: { params: Promise<{ tableId: string }> }) {
  return apiHandler(async () => {
    const user = await requireUser(request)
    const { tableId } = await routeParams(context)
    const input = await readJson(request, createAutomationRuleSchema)
    return { rule: await createAutomationRule(user.id, tableId, input) }
  })
}
