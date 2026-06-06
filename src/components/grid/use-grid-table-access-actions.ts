"use client"

import { useEffect, useState, type Dispatch, type FormEvent, type SetStateAction } from "react"
import { apiFetch, formatError } from "@/lib/api"
import type { Table, TableMember } from "@/lib/types"

export interface TableAccessDraft {
  accessDraft: string
  recordScopeDraft: string
  recordOwnerFieldIdDraft: string
}

export function tableAccessDraftFromTable(table?: Pick<Table, "visibility" | "recordScope" | "recordOwnerFieldId"> | null): TableAccessDraft {
  return {
    accessDraft: table?.visibility ?? "workspace",
    recordScopeDraft: table?.recordScope ?? "workspace",
    recordOwnerFieldIdDraft: table?.recordOwnerFieldId ?? ""
  }
}

export function buildTableAccessPayload(draft: TableAccessDraft) {
  return {
    visibility: draft.accessDraft,
    recordScope: draft.recordScopeDraft,
    recordOwnerFieldId: draft.recordScopeDraft === "ownerField" ? draft.recordOwnerFieldIdDraft : null
  }
}

export function mergeTableAccessUpdate(
  current: Table | null,
  table: Pick<Table, "visibility" | "recordScope" | "recordOwnerFieldId" | "members">
): Table | null {
  if (!current) return current
  return {
    ...current,
    visibility: table.visibility,
    recordScope: table.recordScope,
    recordOwnerFieldId: table.recordOwnerFieldId,
    members: table.members
  }
}

export function upsertTableMember(current: Table | null, member: TableMember): Table | null {
  if (!current) return current
  const members = current.members ?? []
  return {
    ...current,
    members: [...members.filter((item) => item.userId !== member.userId), member]
  }
}

export function removeTableMemberFromTable(current: Table | null, userId: string): Table | null {
  if (!current) return current
  return {
    ...current,
    members: (current.members ?? []).filter((member) => member.userId !== userId)
  }
}

export function useGridTableAccessActions({
  tableId,
  table,
  setTable,
  setBusy,
  setError,
  refreshActivities
}: {
  tableId: string
  table: Table | null
  setTable: Dispatch<SetStateAction<Table | null>>
  setBusy: (busy: boolean) => void
  setError: (error: string) => void
  refreshActivities: () => Promise<void>
}) {
  const [showAccess, setShowAccess] = useState(false)
  const [accessDraft, setAccessDraft] = useState("workspace")
  const [recordScopeDraft, setRecordScopeDraft] = useState("workspace")
  const [recordOwnerFieldIdDraft, setRecordOwnerFieldIdDraft] = useState("")
  const [memberEmail, setMemberEmail] = useState("")
  const [memberRole, setMemberRole] = useState("viewer")

  useEffect(() => {
    const draft = tableAccessDraftFromTable(table)
    setAccessDraft(draft.accessDraft)
    setRecordScopeDraft(draft.recordScopeDraft)
    setRecordOwnerFieldIdDraft(draft.recordOwnerFieldIdDraft)
  }, [table?.visibility, table?.recordScope, table?.recordOwnerFieldId])

  async function saveTableAccess(event: FormEvent) {
    event.preventDefault()
    if (!table) return
    setBusy(true)
    try {
      const result = await apiFetch<{ table: Pick<Table, "visibility" | "recordScope" | "recordOwnerFieldId" | "members"> }>(`/api/tables/${tableId}/access`, {
        method: "PATCH",
        body: JSON.stringify(buildTableAccessPayload({ accessDraft, recordScopeDraft, recordOwnerFieldIdDraft }))
      })
      setTable((current) => mergeTableAccessUpdate(current, result.table))
      await refreshActivities()
    } catch (err) {
      setError(formatError(err))
    } finally {
      setBusy(false)
    }
  }

  async function addTableMember(event: FormEvent) {
    event.preventDefault()
    const email = memberEmail.trim()
    if (!email) return
    setBusy(true)
    try {
      const result = await apiFetch<{ member: TableMember }>(`/api/tables/${tableId}/members`, {
        method: "POST",
        body: JSON.stringify({ email, role: memberRole })
      })
      setTable((current) => upsertTableMember(current, result.member))
      setMemberEmail("")
      await refreshActivities()
    } catch (err) {
      setError(formatError(err))
    } finally {
      setBusy(false)
    }
  }

  async function removeTableMember(member: TableMember) {
    const label = member.user?.name ?? member.user?.email ?? member.userId
    if (!window.confirm(`移除表成员“${label}”？`)) return
    setBusy(true)
    try {
      await apiFetch(`/api/tables/${tableId}/members`, {
        method: "DELETE",
        body: JSON.stringify({ userId: member.userId })
      })
      setTable((current) => removeTableMemberFromTable(current, member.userId))
      await refreshActivities()
    } catch (err) {
      setError(formatError(err))
    } finally {
      setBusy(false)
    }
  }

  return {
    showAccess,
    setShowAccess,
    accessDraft,
    setAccessDraft,
    recordScopeDraft,
    setRecordScopeDraft,
    recordOwnerFieldIdDraft,
    setRecordOwnerFieldIdDraft,
    memberEmail,
    setMemberEmail,
    memberRole,
    setMemberRole,
    saveTableAccess,
    addTableMember,
    removeTableMember
  }
}
