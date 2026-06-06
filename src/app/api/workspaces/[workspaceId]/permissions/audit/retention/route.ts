import { z } from "zod"
import { requireUser } from "@/server/auth/session"
import { apiHandler, readJson } from "@/server/common/http"
import { routeParams } from "@/server/common/route-params"
import { getPermissionAuditRetention, prunePermissionAuditRetention } from "@/server/modules/permissions/permission-audit"

const permissionAuditRetentionSchema = z.object({
  retentionDays: z.number().int().optional(),
  confirm: z.boolean().optional()
})

function retentionDaysFromUrl(url: URL) {
  const value = url.searchParams.get("retentionDays")
  if (!value) return undefined
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : undefined
}

export async function GET(request: Request, context: { params: Promise<{ workspaceId: string }> }) {
  return apiHandler(async () => {
    const user = await requireUser(request)
    const { workspaceId } = await routeParams(context)
    const url = new URL(request.url)
    return { retention: await getPermissionAuditRetention(user.id, workspaceId, { retentionDays: retentionDaysFromUrl(url) }) }
  })
}

export async function POST(request: Request, context: { params: Promise<{ workspaceId: string }> }) {
  return apiHandler(async () => {
    const user = await requireUser(request)
    const { workspaceId } = await routeParams(context)
    const input = await readJson(request, permissionAuditRetentionSchema)
    return await prunePermissionAuditRetention(user.id, workspaceId, input)
  })
}
