import { requireUser } from "@/server/auth/session"
import { apiHandler, readJson } from "@/server/common/http"
import { routeParams } from "@/server/common/route-params"
import { updateAutomationRuleSchema } from "@/server/common/schemas"
import { deleteAutomationRule, updateAutomationRule } from "@/server/modules/automations/automation.service"

export async function PATCH(request: Request, context: { params: Promise<{ automationId: string }> }) {
  return apiHandler(async () => {
    const user = await requireUser(request)
    const { automationId } = await routeParams(context)
    const input = await readJson(request, updateAutomationRuleSchema)
    return { rule: await updateAutomationRule(user.id, automationId, input) }
  })
}

export async function DELETE(request: Request, context: { params: Promise<{ automationId: string }> }) {
  return apiHandler(async () => {
    const user = await requireUser(request)
    const { automationId } = await routeParams(context)
    return await deleteAutomationRule(user.id, automationId)
  })
}
