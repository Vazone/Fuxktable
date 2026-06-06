import { requireUser } from "@/server/auth/session"
import { apiHandler, readJson } from "@/server/common/http"
import { routeParams } from "@/server/common/route-params"
import { createCommentSchema } from "@/server/common/schemas"
import { createRecordComment, listRecordComments } from "@/server/modules/comments/comment.service"

export async function GET(request: Request, context: { params: Promise<{ recordId: string }> }) {
  return apiHandler(async () => {
    const user = await requireUser(request)
    const { recordId } = await routeParams(context)
    return await listRecordComments(user.id, recordId)
  })
}

export async function POST(request: Request, context: { params: Promise<{ recordId: string }> }) {
  return apiHandler(async () => {
    const user = await requireUser(request)
    const { recordId } = await routeParams(context)
    const input = await readJson(request, createCommentSchema)
    return { comment: await createRecordComment(user.id, recordId, input) }
  })
}
