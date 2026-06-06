"use client"

import { FormEvent } from "react"
import { Shield, Trash2, UserPlus, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input, Select } from "@/components/ui/input"
import { memberRoleLabel } from "@/lib/role-labels"
import type { Table, TableMember } from "@/lib/types"

export function TableAccessDialog({
  table,
  busy,
  accessDraft,
  recordScopeDraft,
  recordOwnerFieldIdDraft,
  memberEmail,
  memberRole,
  onAccessDraftChange,
  onRecordScopeDraftChange,
  onRecordOwnerFieldIdDraftChange,
  onMemberEmailChange,
  onMemberRoleChange,
  onSaveAccess,
  onAddMember,
  onRemoveMember,
  onClose
}: {
  table: Table
  busy: boolean
  accessDraft: string
  recordScopeDraft: string
  recordOwnerFieldIdDraft: string
  memberEmail: string
  memberRole: string
  onAccessDraftChange: (value: string) => void
  onRecordScopeDraftChange: (value: string) => void
  onRecordOwnerFieldIdDraftChange: (value: string) => void
  onMemberEmailChange: (value: string) => void
  onMemberRoleChange: (value: string) => void
  onSaveAccess: (event: FormEvent) => void
  onAddMember: (event: FormEvent) => void
  onRemoveMember: (member: TableMember) => void
  onClose: () => void
}) {
  const userFields = (table.fields ?? []).filter((field) => field.type === "user")
  const accessUnchanged =
    accessDraft === (table.visibility ?? "workspace") &&
    recordScopeDraft === (table.recordScope ?? "workspace") &&
    (recordScopeDraft !== "ownerField" || recordOwnerFieldIdDraft === (table.recordOwnerFieldId ?? ""))
  const missingOwnerField = recordScopeDraft === "ownerField" && !recordOwnerFieldIdDraft

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/30 p-4">
      <div className="w-full max-w-xl rounded-md border border-line bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-line px-4 py-3">
          <div className="flex min-w-0 items-center gap-2">
            <Shield size={17} className="text-moss" />
            <h2 className="truncate text-base font-semibold text-ink">{table.name} 权限</h2>
          </div>
          <button className="rounded p-1 text-ink/45 hover:bg-paper hover:text-ink" title="关闭" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        <div className="grid gap-4 p-4">
          <form className="grid gap-3" onSubmit={onSaveAccess}>
            <div className="grid gap-2 sm:grid-cols-2">
              <label className="grid gap-1 text-xs font-medium text-ink/55">
                表可见性
                <Select value={accessDraft} onChange={(event) => onAccessDraftChange(event.target.value)}>
                  <option value="workspace">工作区可见</option>
                  <option value="private">仅表成员可见</option>
                </Select>
              </label>
              <label className="grid gap-1 text-xs font-medium text-ink/55">
                记录范围
                <Select value={recordScopeDraft} onChange={(event) => onRecordScopeDraftChange(event.target.value)}>
                  <option value="workspace">表成员可见全部记录</option>
                  <option value="creator">仅创建人可见</option>
                  <option value="ownerField">按用户字段分配</option>
                  <option value="filter">按条件规则</option>
                </Select>
              </label>
            </div>
            {recordScopeDraft === "ownerField" ? (
              <label className="grid gap-1 text-xs font-medium text-ink/55">
                记录负责人字段
                <Select value={recordOwnerFieldIdDraft} onChange={(event) => onRecordOwnerFieldIdDraftChange(event.target.value)}>
                  <option value="">选择用户字段</option>
                  {userFields.map((field) => (
                    <option key={field.id} value={field.id}>
                      {field.name}
                    </option>
                  ))}
                </Select>
              </label>
            ) : null}
            <Button type="submit" variant="secondary" className="justify-self-end" disabled={busy || accessUnchanged || missingOwnerField}>
              保存
            </Button>
          </form>

          <form className="grid gap-2 sm:grid-cols-[1fr_132px_auto]" onSubmit={onAddMember}>
            <Input type="email" placeholder="成员邮箱" value={memberEmail} onChange={(event) => onMemberEmailChange(event.target.value)} />
            <Select value={memberRole} onChange={(event) => onMemberRoleChange(event.target.value)}>
              <option value="viewer">查看者</option>
              <option value="editor">编辑者</option>
              <option value="manager">管理者</option>
            </Select>
            <Button type="submit" variant="primary" icon={<UserPlus size={16} />} disabled={busy || !memberEmail.trim()}>
              添加
            </Button>
          </form>

          <div className="max-h-72 overflow-auto rounded-md border border-line">
            {(table.members ?? []).length === 0 ? (
              <div className="px-3 py-6 text-center text-sm text-ink/45">暂无表成员</div>
            ) : (
              <div className="divide-y divide-line">
                {(table.members ?? []).map((member) => (
                  <div key={member.id} className="grid grid-cols-[1fr_auto_auto] items-center gap-3 px-3 py-2">
                    <div className="min-w-0">
                      <div className="truncate text-sm font-medium text-ink">{member.user?.name ?? member.user?.email ?? member.userId}</div>
                      <div className="truncate text-xs text-ink/50">{member.user?.email ?? member.userId}</div>
                    </div>
                    <span className="rounded border border-line bg-paper px-2 py-1 text-xs font-medium text-ink/60">{memberRoleLabel(member.role)}</span>
                    <button
                      type="button"
                      className="rounded p-1 text-ink/40 hover:bg-berry/10 hover:text-berry disabled:cursor-not-allowed disabled:opacity-40"
                      title="移除成员"
                      disabled={busy}
                      onClick={() => onRemoveMember(member)}
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
