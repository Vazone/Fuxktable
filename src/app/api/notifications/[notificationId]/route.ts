import { requireUser } from "@/server/auth/session"
import { apiHandler, readJson } from "@/server/common/http"
import { routeParams } from "@/server/common/route-params"
import { updateNotificationSchema } from "@/server/common/schemas"
import { markNotification } from "@/server/modules/notifications/notification.service"

export async function PATCH(request: Request, context: { params: Promise<{ notificationId: string }> }) {
  return apiHandler(async () => {
    const user = await requireUser(request)
    const { notificationId } = await routeParams(context)
    const input = await readJson(request, updateNotificationSchema)
    return { notification: await markNotification(user.id, notificationId, input.read) }
  })
}
