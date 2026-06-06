"use client"

import type { FormEvent } from "react"
import { AutomationPanel, type AutomationCreateInput } from "@/components/grid/automation-panel"
import { CreateTableDialog } from "@/components/grid/create-table-dialog"
import { FieldSettingsDialog } from "@/components/grid/field-settings-dialog"
import { FormShareDialog } from "@/components/grid/form-share-dialog"
import { ImportDialog } from "@/components/grid/import-dialog"
import { RecordDetailDrawer, type ApprovalAction } from "@/components/grid/record-detail-drawer"
import { TableAccessDialog } from "@/components/grid/table-access-dialog"
import type { FieldDraft } from "@/components/grid/use-grid-field-actions"
import type { AutomationRule, Comment, DataRecord, Field, FormShare, RecordOption, Table, TableMember, ViewConfig } from "@/lib/types"

type RelationLookups = Record<string, Record<string, RecordOption>>
type FieldSettingsInput = { name?: string; visibility?: "workspace" | "private"; isRequired?: boolean; sortOrder?: number }

interface GridPageOverlaysProps {
  selectedRecord: DataRecord | null
  fields: Field[]
  comments: Comment[]
  commentText: string
  commentBusy: boolean
  approvalBusy: boolean
  relationLookups: RelationLookups
  onCommentTextChange: (value: string) => void
  onCreateComment: (event: FormEvent<HTMLFormElement>) => void
  onDeleteComment: (comment: Comment) => void
  onApprovalAction: (action: ApprovalAction) => void
  onCloseRecord: () => void

  showAutomations: boolean
  automationRules: AutomationRule[]
  busy: boolean
  onCreateAutomation: (input: AutomationCreateInput) => Promise<void>
  onToggleAutomation: (rule: AutomationRule) => Promise<void>
  onDeleteAutomation: (rule: AutomationRule) => Promise<void>
  onCloseAutomations: () => void

  showFormShare: boolean
  formShare: FormShare | null
  formShareUrl: string
  onCopyFormShareUrl: () => void
  onToggleFormShare: () => void
  onCloseFormShare: () => void

  showAccess: boolean
  table: Table | null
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
  onCloseAccess: () => void

  showCreateTable: boolean
  newTableName: string
  onTableNameChange: (value: string) => void
  onCreateTable: (event: FormEvent<HTMLFormElement>) => void
  onCloseCreateTable: () => void

  showFields: boolean
  baseTables: Table[]
  config: ViewConfig
  newField: FieldDraft
  onNewFieldChange: (field: FieldDraft) => void
  onCreateField: (event: FormEvent<HTMLFormElement>) => void
  onUpdateFieldSettings: (field: Field, input: FieldSettingsInput) => void
  onUpdateFieldWidth: (field: Field, width: number, persist?: boolean) => void
  onToggleFieldHidden: (field: Field, hidden: boolean) => void
  onDeleteField: (field: Field) => void
  onCloseFields: () => void

  showImport: boolean
  csvText: string
  onCsvTextChange: (value: string) => void
  onImportSubmit: (event: FormEvent<HTMLFormElement>) => void
  onCloseImport: () => void
}

export function GridPageOverlays({
  selectedRecord,
  fields,
  comments,
  commentText,
  commentBusy,
  approvalBusy,
  relationLookups,
  onCommentTextChange,
  onCreateComment,
  onDeleteComment,
  onApprovalAction,
  onCloseRecord,
  showAutomations,
  automationRules,
  busy,
  onCreateAutomation,
  onToggleAutomation,
  onDeleteAutomation,
  onCloseAutomations,
  showFormShare,
  formShare,
  formShareUrl,
  onCopyFormShareUrl,
  onToggleFormShare,
  onCloseFormShare,
  showAccess,
  table,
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
  onCloseAccess,
  showCreateTable,
  newTableName,
  onTableNameChange,
  onCreateTable,
  onCloseCreateTable,
  showFields,
  baseTables,
  config,
  newField,
  onNewFieldChange,
  onCreateField,
  onUpdateFieldSettings,
  onUpdateFieldWidth,
  onToggleFieldHidden,
  onDeleteField,
  onCloseFields,
  showImport,
  csvText,
  onCsvTextChange,
  onImportSubmit,
  onCloseImport
}: GridPageOverlaysProps) {
  return (
    <>
      {selectedRecord ? (
        <RecordDetailDrawer
          record={selectedRecord}
          fields={fields}
          comments={comments}
          commentText={commentText}
          commentBusy={commentBusy}
          approvalBusy={approvalBusy}
          relationLookups={relationLookups}
          onCommentTextChange={onCommentTextChange}
          onCreateComment={onCreateComment}
          onDeleteComment={onDeleteComment}
          onApprovalAction={(action) => onApprovalAction(action)}
          onClose={onCloseRecord}
        />
      ) : null}

      {showAutomations ? (
        <AutomationPanel
          fields={fields}
          rules={automationRules}
          busy={busy}
          onCreate={onCreateAutomation}
          onToggle={onToggleAutomation}
          onDelete={onDeleteAutomation}
          onClose={onCloseAutomations}
        />
      ) : null}

      {showFormShare && formShare ? (
        <FormShareDialog share={formShare} url={formShareUrl} busy={busy} onCopy={onCopyFormShareUrl} onToggle={onToggleFormShare} onClose={onCloseFormShare} />
      ) : null}

      {showAccess && table ? (
        <TableAccessDialog
          table={table}
          busy={busy}
          accessDraft={accessDraft}
          recordScopeDraft={recordScopeDraft}
          recordOwnerFieldIdDraft={recordOwnerFieldIdDraft}
          memberEmail={memberEmail}
          memberRole={memberRole}
          onAccessDraftChange={onAccessDraftChange}
          onRecordScopeDraftChange={onRecordScopeDraftChange}
          onRecordOwnerFieldIdDraftChange={onRecordOwnerFieldIdDraftChange}
          onMemberEmailChange={onMemberEmailChange}
          onMemberRoleChange={onMemberRoleChange}
          onSaveAccess={onSaveAccess}
          onAddMember={onAddMember}
          onRemoveMember={onRemoveMember}
          onClose={onCloseAccess}
        />
      ) : null}

      {showCreateTable ? <CreateTableDialog tableName={newTableName} onTableNameChange={onTableNameChange} onSubmit={onCreateTable} onClose={onCloseCreateTable} /> : null}

      {showFields ? (
        <FieldSettingsDialog
          fields={fields}
          baseTables={baseTables}
          config={config}
          newField={newField}
          onNewFieldChange={onNewFieldChange}
          onCreateField={onCreateField}
          onUpdateFieldSettings={onUpdateFieldSettings}
          onUpdateFieldWidth={onUpdateFieldWidth}
          onToggleFieldHidden={onToggleFieldHidden}
          onDeleteField={onDeleteField}
          onClose={onCloseFields}
        />
      ) : null}

      {showImport ? <ImportDialog csvText={csvText} busy={busy} onCsvTextChange={onCsvTextChange} onSubmit={onImportSubmit} onClose={onCloseImport} /> : null}
    </>
  )
}
