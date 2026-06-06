import { requireUser } from "@/server/auth/session"
import { apiHandler } from "@/server/common/http"
import { routeParams } from "@/server/common/route-params"
import { deleteComment } from "@/server/modules/comments/comment.service"

export async function DELETE(request: Request, context: { params: Promise<{ commentId: string }> }) {
  return apiHandler(async () => {
    const user = await requireUser(request)
    const { commentId } = await routeParams(context)
    return await deleteComment(user.id, commentId)
  })
}
