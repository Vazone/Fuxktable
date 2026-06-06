"use client"

import { useCallback, useEffect, useState, type Dispatch, type FormEvent, type SetStateAction } from "react"
import { replaceRecord } from "@/components/grid/grid-record-state"
import type { ApprovalAction } from "@/components/grid/record-detail-drawer"
import { apiFetch, formatError } from "@/lib/api"
import type { Comment, DataRecord } from "@/lib/types"

type SetRecords = Dispatch<SetStateAction<DataRecord[]>>

export function requestedRecordIdFromSearch(search: string) {
  return new URLSearchParams(search).get("recordId")
}

export function requestedRecordToOpen({
  requestedRecordId,
  openedRequestedRecordId,
  records
}: {
  requestedRecordId: string | null
  openedRequestedRecordId: string | null
  records: DataRecord[]
}) {
  if (!requestedRecordId || openedRequestedRecordId === requestedRecordId) return null
  return records.find((record) => record.id === requestedRecordId) ?? null
}

export function appendComment(comments: Comment[], comment: Comment) {
  return [...comments, comment]
}

export function removeComment(comments: Comment[], commentId: string) {
  return comments.filter((comment) => comment.id !== commentId)
}

export function useGridRecordDetailActions({
  tableId,
  viewId,
  records,
  setRecords,
  setError,
  refreshActivities
}: {
  tableId: string
  viewId: string
  records: DataRecord[]
  setRecords: SetRecords
  setError: (error: string) => void
  refreshActivities: () => Promise<void>
}) {
  const [selectedRecord, setSelectedRecord] = useState<DataRecord | null>(null)
  const [requestedRecordId, setRequestedRecordId] = useState<string | null>(null)
  const [openedRequestedRecordId, setOpenedRequestedRecordId] = useState<string | null>(null)
  const [comments, setComments] = useState<Comment[]>([])
  const [commentText, setCommentText] = useState("")
  const [commentBusy, setCommentBusy] = useState(false)
  const [approvalBusy, setApprovalBusy] = useState(false)

  const loadComments = useCallback(async (recordId: string) => {
    const result = await apiFetch<{ comments: Comment[] }>(`/api/records/${recordId}/comments`)
    setComments(result.comments)
  }, [])

  const openRecord = useCallback(
    async (record: DataRecord) => {
      setSelectedRecord(record)
      setCommentText("")
      setComments([])
      setCommentBusy(true)
      try {
        await loadComments(record.id)
      } catch (err) {
        setError(formatError(err))
      } finally {
        setCommentBusy(false)
      }
    },
    [loadComments, setError]
  )

  const closeRecord = useCallback(() => {
    setSelectedRecord(null)
  }, [])

  const createComment = useCallback(
    async (event: FormEvent<HTMLFormElement>) => {
      event.preventDefault()
      if (!selectedRecord || !commentText.trim()) return
      setCommentBusy(true)
      try {
        const result = await apiFetch<{ comment: Comment }>(`/api/records/${selectedRecord.id}/comments`, {
          method: "POST",
          body: JSON.stringify({ body: commentText })
        })
        setComments((items) => appendComment(items, result.comment))
        setCommentText("")
        void refreshActivities()
      } catch (err) {
        setError(formatError(err))
      } finally {
        setCommentBusy(false)
      }
    },
    [commentText, refreshActivities, selectedRecord, setError]
  )

  const deleteRecordComment = useCallback(
    async (comment: Comment) => {
      setCommentBusy(true)
      try {
        await apiFetch(`/api/comments/${comment.id}`, { method: "DELETE" })
        setComments((items) => removeComment(items, comment.id))
        void refreshActivities()
      } catch (err) {
        setError(formatError(err))
      } finally {
        setCommentBusy(false)
      }
    },
    [refreshActivities, setError]
  )

  const runApprovalAction = useCallback(
    async (action: ApprovalAction) => {
      if (!selectedRecord) return
      setApprovalBusy(true)
      setError("")
      try {
        const result = await apiFetch<{ record: DataRecord }>(`/api/records/${selectedRecord.id}/approval`, {
          method: "POST",
          body: JSON.stringify({ action, version: selectedRecord.version })
        })
        setRecords((items) => replaceRecord(items, result.record))
        setSelectedRecord(result.record)
        void refreshActivities()
      } catch (err) {
        setError(formatError(err))
      } finally {
        setApprovalBusy(false)
      }
    },
    [refreshActivities, selectedRecord, setError, setRecords]
  )

  useEffect(() => {
    setRequestedRecordId(requestedRecordIdFromSearch(window.location.search))
    setOpenedRequestedRecordId(null)
  }, [tableId, viewId])

  useEffect(() => {
    const record = requestedRecordToOpen({ requestedRecordId, openedRequestedRecordId, records })
    if (!record) return
    setOpenedRequestedRecordId(requestedRecordId)
    void openRecord(record)
  }, [openedRequestedRecordId, openRecord, records, requestedRecordId])

  return {
    selectedRecord,
    setSelectedRecord,
    comments,
    commentText,
    setCommentText,
    commentBusy,
    approvalBusy,
    openRecord,
    closeRecord,
    createComment,
    deleteRecordComment,
    runApprovalAction
  }
}
