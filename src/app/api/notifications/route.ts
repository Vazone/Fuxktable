import { requireUser } from "@/server/auth/session"
import { apiHandler, getQueryNumber, readJson } from "@/server/common/http"
import { updateNotificationSchema } from "@/server/common/schemas"
import { listNotifications, markAllNotifications } from "@/server/modules/notifications/notification.service"

export async function GET(request: Request) {
  return apiHandler(async () => {
    const user = await requireUser(request)
    const url = new URL(request.url)
    return await listNotifications(user.id, {
      page: getQueryNumber(url, "page", 1, { min: 1 }),
      pageSize: getQueryNumber(url, "pageSize", 20, { min: 1, max: 100 }),
      unreadOnly: url.searchParams.get("unreadOnly") === "true"
    })
  })
}

export async function PATCH(request: Request) {
  return apiHandler(async () => {
    const user = await requireUser(request)
    const input = await readJson(request, updateNotificationSchema)
    return await markAllNotifications(user.id, input.read)
  })
}
