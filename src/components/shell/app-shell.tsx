"use client"

import Link from "next/link"
import { Bell, CheckCheck, LogOut, Table2 } from "lucide-react"
import { useRouter } from "next/navigation"
import { useEffect, useState } from "react"
import { Button } from "@/components/ui/button"
import { apiFetch } from "@/lib/api"
import { APP_NAME } from "@/lib/brand"
import type { Notification, User } from "@/lib/types"

function shortTime(value: string) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ""
  return date.toLocaleString("zh-CN", { month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" })
}

function notificationHref(notification: Notification) {
  const firstView = notification.table?.views?.[0]
  return notification.tableId && firstView ? `/tables/${notification.tableId}/views/${firstView.id}` : "/workspaces"
}

export function AppShell({ user, children }: { user?: User | null; children: React.ReactNode }) {
  const router = useRouter()
  const [notifications, setNotifications] = useState<Notification[]>([])
  const [unread, setUnread] = useState(0)
  const [showNotifications, setShowNotifications] = useState(false)

  async function loadNotifications() {
    if (!user) return
    const result = await apiFetch<{ items: Notification[]; unread: number }>("/api/notifications?pageSize=10")
    setNotifications(result.items)
    setUnread(result.unread)
  }

  useEffect(() => {
    void loadNotifications()
  }, [user?.id])

  async function logout() {
    await apiFetch("/api/auth/logout", { method: "POST" })
    router.replace("/auth/login")
  }

  async function markNotification(notification: Notification, read = true) {
    await apiFetch(`/api/notifications/${notification.id}`, {
      method: "PATCH",
      body: JSON.stringify({ read })
    })
    await loadNotifications()
  }

  async function markAllRead() {
    await apiFetch("/api/notifications", {
      method: "PATCH",
      body: JSON.stringify({ read: true })
    })
    await loadNotifications()
  }

  return (
    <div className="min-h-screen bg-paper">
      <header className="sticky top-0 z-20 border-b border-line bg-paper/95 backdrop-blur">
        <div className="flex h-14 items-center justify-between gap-3 px-3 sm:px-4">
          <Link href="/workspaces" className="flex min-w-0 items-center gap-2 text-sm font-semibold text-ink">
            <span className="flex size-8 items-center justify-center rounded-md bg-ink text-white">
              <Table2 size={17} />
            </span>
            <span className="truncate">{APP_NAME}</span>
          </Link>
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-3">
            {user ? (
              <div className="relative">
                <Button
                  title="通知"
                  variant="ghost"
                  icon={<Bell size={16} />}
                  onClick={() => {
                    setShowNotifications((value) => !value)
                    void loadNotifications()
                  }}
                />
                {unread ? (
                  <span className="absolute -right-1 -top-1 min-w-5 rounded-full bg-berry px-1.5 text-center text-[11px] font-semibold leading-5 text-white">
                    {unread > 99 ? "99+" : unread}
                  </span>
                ) : null}
                {showNotifications ? (
                  <div className="absolute right-0 top-11 z-40 w-[min(380px,calc(100vw-24px))] overflow-hidden rounded-md border border-line bg-white shadow-soft">
                    <div className="flex h-11 items-center justify-between border-b border-line px-3">
                      <div className="flex items-center gap-2 text-sm font-semibold text-ink">
                        <Bell size={15} />
                        通知
                      </div>
                      <Button title="全部已读" variant="ghost" icon={<CheckCheck size={15} />} onClick={markAllRead} disabled={!unread} />
                    </div>
                    <div className="max-h-96 overflow-auto">
                      {notifications.length === 0 ? (
                        <p className="px-3 py-8 text-center text-sm text-ink/45">暂无通知</p>
                      ) : (
                        notifications.map((notification) => (
                          <article key={notification.id} className={`border-b border-line px-3 py-2 last:border-b-0 ${notification.readAt ? "bg-white" : "bg-moss/5"}`}>
                            <div className="flex items-start gap-2">
                              <Link
                                href={notificationHref(notification)}
                                className="min-w-0 flex-1"
                                onClick={() => {
                                  setShowNotifications(false)
                                  if (!notification.readAt) void markNotification(notification)
                                }}
                              >
                                <p className="truncate text-sm font-medium text-ink">{notification.title}</p>
                                {notification.body ? <p className="mt-0.5 break-words text-xs leading-5 text-ink/60">{notification.body}</p> : null}
                                <p className="mt-1 truncate text-xs text-ink/40">
                                  {notification.actor?.name ?? "系统"} · {shortTime(notification.createdAt)}
                                </p>
                              </Link>
                              {!notification.readAt ? (
                                <button title="标记已读" className="shrink-0 text-moss hover:text-ink" onClick={() => markNotification(notification)}>
                                  <CheckCheck size={15} />
                                </button>
                              ) : null}
                            </div>
                          </article>
                        ))
                      )}
                    </div>
                  </div>
                ) : null}
              </div>
            ) : null}
            {user ? <span className="hidden max-w-48 truncate text-sm text-ink/70 sm:block">{user.name}</span> : null}
            {user ? <Button title="退出" variant="ghost" icon={<LogOut size={16} />} onClick={logout} /> : null}
          </div>
        </div>
      </header>
      <main>{children}</main>
    </div>
  )
}
