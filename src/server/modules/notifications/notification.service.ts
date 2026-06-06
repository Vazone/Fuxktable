import { Prisma } from "@prisma/client"
import { notFound } from "@/server/common/errors"
import { jsonObject } from "@/server/common/json"
import { prisma } from "@/server/db/prisma"
import { requirePermission } from "@/server/permissions/policy"
import { requireRecordScope } from "@/server/modules/records/record-permissions"
import { getRecordWithWorkspace } from "@/server/modules/tables/resource"
import { requireTablePermission } from "@/server/modules/tables/table-permissions"
import { visibleViewWhere } from "@/server/modules/views/view-permissions"

type NotificationClient = Prisma.TransactionClient | typeof prisma

export interface CreateNotificationsInput {
  userIds: string[]
  actorId?: string | null
  workspaceId?: string | null
  tableId?: string | null
  recordId?: string | null
  type: string
  title: string
  body?: string | null
  payload?: Record<string, unknown>
}

const notificationInclude = {
  actor: { select: { id: true, email: true, name: true, avatarUrl: true } },
  table: {
    select: {
      id: true,
      name: true,
      icon: true,
      views: {
        where: { deletedAt: null },
        orderBy: { sortOrder: "asc" },
        select: { id: true, name: true, type: true }
      }
    }
  }
} satisfies Prisma.NotificationInclude

type NotificationItem = Prisma.NotificationGetPayload<{ include: typeof notificationInclude }>

async function canReadNotificationTarget(userId: string, notification: Pick<NotificationItem, "workspaceId" | "tableId" | "recordId">) {
  try {
    if (notification.workspaceId) await requirePermission(userId, notification.workspaceId, "read")
    if (notification.tableId) await requireTablePermission(userId, notification.tableId, "read")
    if (notification.recordId) {
      const record = await getRecordWithWorkspace(notification.recordId)
      await requireRecordScope(userId, record, "read")
    }
    return true
  } catch {
    return false
  }
}

async function filterReadableNotifications(userId: string, notifications: NotificationItem[]) {
  const visibility = await Promise.all(notifications.map((notification) => canReadNotificationTarget(userId, notification)))
  return notifications.filter((_, index) => visibility[index])
}

async function withVisibleNotificationViews(userId: string, notifications: NotificationItem[]) {
  const tableIds = [...new Set(notifications.map((notification) => notification.table?.id).filter((id): id is string => Boolean(id)))]
  if (tableIds.length === 0) return notifications
  const views = await prisma.view.findMany({
    where: { tableId: { in: tableIds }, ...visibleViewWhere(userId) },
    orderBy: { sortOrder: "asc" },
    select: { id: true, name: true, type: true, tableId: true }
  })
  const byTable = new Map<string, Array<{ id: string; name: string; type: string }>>()
  for (const view of views) {
    byTable.set(view.tableId, [...(byTable.get(view.tableId) ?? []), { id: view.id, name: view.name, type: view.type }])
  }
  return notifications.map((notification) =>
    notification.table ? { ...notification, table: { ...notification.table, views: byTable.get(notification.table.id) ?? [] } } : notification
  )
}

export async function createNotifications(input: CreateNotificationsInput, db: NotificationClient = prisma) {
  const userIds = [...new Set(input.userIds)].filter(Boolean)
  if (userIds.length === 0) return { count: 0 }
  await db.notification.createMany({
    data: userIds.map((userId) => ({
      userId,
      actorId: input.actorId ?? null,
      workspaceId: input.workspaceId ?? null,
      tableId: input.tableId ?? null,
      recordId: input.recordId ?? null,
      type: input.type,
      title: input.title,
      body: input.body ?? null,
      payload: jsonObject(input.payload ?? {})
    }))
  })
  return { count: userIds.length }
}

export async function listNotifications(userId: string, options: { page: number; pageSize: number; unreadOnly: boolean }) {
  const skip = (options.page - 1) * options.pageSize
  const notifications = await prisma.notification.findMany({
    where: { userId },
    include: notificationInclude,
    orderBy: { createdAt: "desc" }
  })
  const readable = await filterReadableNotifications(userId, notifications)
  const filtered = options.unreadOnly ? readable.filter((item) => !item.readAt) : readable
  const withViews = await withVisibleNotificationViews(userId, filtered)
  return {
    items: withViews.slice(skip, skip + options.pageSize),
    total: withViews.length,
    unread: readable.filter((item) => !item.readAt).length,
    page: options.page,
    pageSize: options.pageSize
  }
}

export async function markNotification(userId: string, notificationId: string, read: boolean) {
  const notification = await prisma.notification.findFirst({
    where: { id: notificationId, userId },
    include: notificationInclude
  })
  if (!notification || !(await canReadNotificationTarget(userId, notification))) throw notFound("Notification not found")
  const updated = await prisma.notification.update({
    where: { id: notificationId },
    data: { readAt: read ? new Date() : null },
    include: notificationInclude
  })
  return (await withVisibleNotificationViews(userId, [updated]))[0]
}

export async function markAllNotifications(userId: string, read: boolean) {
  const notifications = await prisma.notification.findMany({
    where: { userId, ...(read ? { readAt: null } : {}) },
    include: notificationInclude
  })
  const readable = await filterReadableNotifications(userId, notifications)
  const result = await prisma.notification.updateMany({
    where: { id: { in: readable.map((notification) => notification.id) } },
    data: { readAt: read ? new Date() : null }
  })
  return { ok: true, count: result.count }
}
