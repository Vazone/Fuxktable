"use client"

import { useState } from "react"
import { apiFetch, formatError } from "@/lib/api"
import type { FormShare, View } from "@/lib/types"

export function buildFormShareUrl(origin: string, share: Pick<FormShare, "token"> | null) {
  const cleanOrigin = origin.replace(/\/+$/, "")
  if (!cleanOrigin || !share?.token) return ""
  return `${cleanOrigin}/forms/${share.token}`
}

export function useGridFormShareActions({
  currentView,
  setBusy,
  setError,
  refreshActivities
}: {
  currentView?: View
  setBusy: (busy: boolean) => void
  setError: (error: string) => void
  refreshActivities: () => Promise<void>
}) {
  const [formShare, setFormShare] = useState<FormShare | null>(null)
  const [showFormShare, setShowFormShare] = useState(false)
  const formShareUrl = buildFormShareUrl(typeof window === "undefined" ? "" : window.location.origin, formShare)

  async function openFormShare() {
    if (!currentView || currentView.type !== "form") return
    setBusy(true)
    setError("")
    try {
      const result = await apiFetch<{ share: FormShare }>(`/api/views/${currentView.id}/form-share`, {
        method: "POST",
        body: JSON.stringify({})
      })
      setFormShare(result.share)
      setShowFormShare(true)
      await refreshActivities()
    } catch (err) {
      setError(formatError(err))
    } finally {
      setBusy(false)
    }
  }

  async function toggleFormShare() {
    if (!currentView || !formShare) return
    setBusy(true)
    try {
      const result = await apiFetch<{ share: FormShare }>(`/api/views/${currentView.id}/form-share`, {
        method: "PATCH",
        body: JSON.stringify({ enabled: !formShare.enabled })
      })
      setFormShare(result.share)
      await refreshActivities()
    } catch (err) {
      setError(formatError(err))
    } finally {
      setBusy(false)
    }
  }

  async function copyFormShareUrl() {
    if (!formShareUrl) return
    if (!navigator.clipboard) {
      setError("当前浏览器不支持复制，请手动复制链接")
      return
    }
    try {
      await navigator.clipboard.writeText(formShareUrl)
    } catch (err) {
      setError(formatError(err))
    }
  }

  return {
    formShare,
    formShareUrl,
    showFormShare,
    setShowFormShare,
    openFormShare,
    toggleFormShare,
    copyFormShareUrl
  }
}
