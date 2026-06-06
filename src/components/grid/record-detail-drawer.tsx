"use client"

import { CheckCircle2, MessageSquare, RotateCcw, Send, Table2, Trash2, X, XCircle } from "lucide-react"
import type { FormEvent } from "react"
import { FieldValueDisplay, fieldValueText } from "@/components/grid/field-value-display"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/input"
import type { Comment, DataRecord, Field, RecordOption } from "@/lib/types"

function shortTime(value: string) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ""
  return date.toLocaleString("zh-CN", { month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" })
}

type RelationLookups = Record<string, Record<string, RecordOption>>

export type ApprovalAction = "submit" | "approve" | "reject" | "reopen"
type ApprovalState = "draft" | "review" | "approved" | "rejected"
type SelectOption = { id: string; label: string; color?: string }

const approvalLabelAliases: Record<ApprovalState, string[]> = {
  draft: ["草稿", "待提交", "未提交", "draft"],
  review: ["审批中", "待审批", "审核中", "待审核", "review"],
  approved: ["已通过", "通过", "同意", "已审批", "approved"],
  rejected: ["已驳回", "驳回", "拒绝", "rejected"]
}

function fieldConfig(field: Field) {
  return field.config as {
    options?: SelectOption[]
    semantic?: { role?: string; stateModel?: { id?: string } }
  }
}

function normalizeLabel(value: string) {
  return value.trim().toLocaleLowerCase().replace(/\s+/g, "")
}

function stateFromOption(option: SelectOption): ApprovalState | null {
  if (option.id === "draft" || option.id === "review" || option.id === "approved" || option.id === "rejected") return option.id
  const label = normalizeLabel(option.label)
  for (const [state, aliases] of Object.entries(approvalLabelAliases) as Array<[ApprovalState, string[]]>) {
    if (aliases.some((alias) => label === normalizeLabel(alias))) return state
  }
  return null
}

function approvalFieldFor(fields: Field[]) {
  return fields.find((field) => {
    if (field.type !== "singleSelect") return false
    const config = fieldConfig(field)
    return config.semantic?.role === "approvalState" || config.semantic?.stateModel?.id === "approvalState" || field.name.includes("审批")
  })
}

function approvalState(field: Field, value: unknown): ApprovalState | null {
  if (value === null || value === undefined || value === "") return null
  if (typeof value !== "string") return null
  const option = fieldConfig(field).options?.find((item) => item.id === value)
  return option ? stateFromOption(option) : stateFromOption({ id: value, label: value })
}

function approvalActionsForState(state: ApprovalState | null): ApprovalAction[] {
  if (state === "review") return ["approve", "reject"]
  if (state === "approved") return ["reopen"]
  return ["submit"]
}

function approvalActionLabel(action: ApprovalAction, state: ApprovalState | null) {
  if (action === "submit") return state === "rejected" ? "重新提交" : "提交审批"
  if (action === "approve") return "通过"
  if (action === "reject") return "驳回"
  return "重开"
}

function approvalActionIcon(action: ApprovalAction) {
  if (action === "approve") return <CheckCircle2 size={16} />
  if (action === "reject") return <XCircle size={16} />
  if (action === "reopen") return <RotateCcw size={16} />
  return <Send size={16} />
}

function recordTitle(record: DataRecord, fields: Field[], relationLookups?: RelationLookups) {
  const primary = fields.find((field) => field.isPrimary) ?? fields[0]
  return primary ? fieldValueText(primary, record.values[primary.id], relationLookups?.[primary.id]) : record.id
}

export function RecordDetailDrawer({
  record,
  fields,
  comments,
  commentText,
  commentBusy,
  approvalBusy = false,
  relationLookups,
  onCommentTextChange,
  onCreateComment,
  onDeleteComment,
  onApprovalAction,
  onClose
}: {
  record: DataRecord
  fields: Field[]
  comments: Comment[]
  commentText: string
  commentBusy: boolean
  approvalBusy?: boolean
  relationLookups?: RelationLookups
  onCommentTextChange: (value: string) => void
  onCreateComment: (event: FormEvent<HTMLFormElement>) => void
  onDeleteComment: (comment: Comment) => void
  onApprovalAction?: (action: ApprovalAction) => void
  onClose: () => void
}) {
  const approvalField = approvalFieldFor(fields)
  const currentApprovalState = approvalField ? approvalState(approvalField, record.values[approvalField.id]) : null
  const approvalActions = approvalField ? approvalActionsForState(currentApprovalState) : []

  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-ink/30">
      <aside className="flex h-full w-full max-w-xl flex-col border-l border-line bg-white shadow-soft">
        <header className="flex min-h-16 items-center justify-between gap-3 border-b border-line px-4">
          <div className="min-w-0">
            <p className="text-xs text-ink/45">记录详情</p>
            <h2 className="truncate text-base font-semibold text-ink">{recordTitle(record, fields, relationLookups)}</h2>
          </div>
          <Button title="关闭" variant="ghost" icon={<X size={16} />} onClick={onClose} />
        </header>

        <div className="min-h-0 flex-1 overflow-auto p-4">
          {approvalField ? (
            <section className="mb-5 rounded-md border border-line bg-paper px-3 py-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="mb-1 text-xs font-medium text-ink/45">{approvalField.name}</p>
                  <FieldValueDisplay field={approvalField} value={record.values[approvalField.id]} emptyText="未提交" />
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {approvalActions.map((action) => (
                    <Button
                      key={action}
                      variant={action === "reject" ? "danger" : action === "approve" ? "primary" : "secondary"}
                      icon={approvalActionIcon(action)}
                      disabled={approvalBusy || !onApprovalAction}
                      onClick={() => onApprovalAction?.(action)}
                    >
                      {approvalActionLabel(action, currentApprovalState)}
                    </Button>
                  ))}
                </div>
              </div>
            </section>
          ) : null}

          <section>
            <div className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase text-ink/50">
              <Table2 size={14} />
              字段
            </div>
            <div className="overflow-hidden rounded-md border border-line">
              {fields.map((field) => (
                <div key={field.id} className="grid grid-cols-[124px_1fr] border-t border-line first:border-t-0">
                  <div className="min-w-0 bg-paper px-3 py-2 text-xs font-medium text-ink/55">
                    <span className="block truncate">{field.name}</span>
                  </div>
                  <div className="min-w-0 px-3 py-2 text-sm text-ink">
                    <FieldValueDisplay field={field} value={record.values[field.id]} relationOptions={relationLookups?.[field.id]} />
                  </div>
                </div>
              ))}
            </div>
          </section>

          <section className="mt-5">
            <div className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase text-ink/50">
              <MessageSquare size={14} />
              评论
            </div>
            <form onSubmit={onCreateComment}>
              <Textarea className="min-h-24" value={commentText} onChange={(event) => onCommentTextChange(event.target.value)} placeholder="写评论" />
              <div className="mt-2 flex justify-end">
                <Button type="submit" variant="primary" icon={<Send size={16} />} disabled={commentBusy || !commentText.trim()}>
                  发送
                </Button>
              </div>
            </form>

            {comments.length === 0 ? (
              <p className="mt-3 rounded-md border border-dashed border-line bg-paper px-3 py-4 text-sm text-ink/45">暂无评论</p>
            ) : (
              <div className="mt-3 space-y-2">
                {comments.map((comment) => (
                  <article key={comment.id} className="rounded-md border border-line bg-paper px-3 py-2">
                    <div className="mb-1 flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-ink">{comment.author?.name ?? comment.author?.email ?? "成员"}</p>
                        <p className="text-xs text-ink/40">{shortTime(comment.createdAt)}</p>
                      </div>
                      <button title="删除评论" className="shrink-0 text-ink/35 hover:text-berry" onClick={() => onDeleteComment(comment)}>
                        <Trash2 size={14} />
                      </button>
                    </div>
                    <p className="whitespace-pre-wrap break-words text-sm leading-6 text-ink/80">{comment.body}</p>
                  </article>
                ))}
              </div>
            )}
          </section>
        </div>
      </aside>
    </div>
  )
}
