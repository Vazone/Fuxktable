"use client"

import { useRouter } from "next/navigation"
import { useVirtualizer } from "@tanstack/react-virtual"
import { useMemo, useRef, useState } from "react"
import { GridPageOverlays } from "@/components/grid/grid-page-overlays"
import { GridSidebar } from "@/components/grid/grid-sidebar"
import { GridToolbar } from "@/components/grid/grid-toolbar"
import { GridViewSurface } from "@/components/grid/grid-view-surface"
import { useGridAutomationActions } from "@/components/grid/use-grid-automation-actions"
import { useGridCreateTableActions } from "@/components/grid/use-grid-create-table-actions"
import { useGridFieldActions } from "@/components/grid/use-grid-field-actions"
import { useGridFormShareActions } from "@/components/grid/use-grid-form-share-actions"
import { useGridImportExportActions } from "@/components/grid/use-grid-import-export-actions"
import { useGridRecordDetailActions } from "@/components/grid/use-grid-record-detail-actions"
import { useGridRecordActions } from "@/components/grid/use-grid-record-actions"
import { useGridTableAccessActions } from "@/components/grid/use-grid-table-access-actions"
import { useGridTableData } from "@/components/grid/use-grid-table-data"
import { useGridViewActions } from "@/components/grid/use-grid-view-actions"
import { useRelationRecordOptions } from "@/components/grid/use-relation-record-options"
import { fieldWidth, visibleFields } from "@/components/grid/grid-field-utils"
import { AppShell } from "@/components/shell/app-shell"

export default function GridPageClient({ tableId, viewId }: { tableId: string; viewId: string }) {
  const router = useRouter()
  const parentRef = useRef<HTMLDivElement>(null)
  const {
    user,
    table,
    setTable,
    records,
    setRecords,
    activities,
    total,
    setTotal,
    config,
    setConfig,
    error,
    setError,
    busy,
    setBusy,
    loadingMore,
    currentView,
    canLoadMoreRecords,
    load,
    loadMoreRecords,
    refreshActivities
  } = useGridTableData({ tableId, viewId, onUnauthorized: () => router.replace("/auth/login") })
  const [showFields, setShowFields] = useState(false)

  const fields = table?.fields ?? []
  const views = table?.views ?? []
  const baseTables = table?.base?.tables ?? []
  const columns = useMemo(() => visibleFields(fields, config), [fields, config])
  const gridTemplateColumns = `52px ${columns.map((field) => `${fieldWidth(field, config)}px`).join(" ")} 74px`
  const minGridWidth = columns.reduce((sum, field) => sum + fieldWidth(field, config), 126)
  const hiddenCount = fields.length - columns.length
  const currentViewType = currentView?.type ?? "grid"
  const { relationLoadingByField, relationLookups, relationOptionsByField } = useRelationRecordOptions({ fields, records, tableId, onError: setError })
  const {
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
  } = useGridRecordDetailActions({
    tableId,
    viewId,
    records,
    setRecords,
    setError,
    refreshActivities
  })
  const { newField, setNewField, createField, updateFieldSettings, deleteFieldSetting } = useGridFieldActions({
    tableId,
    baseTables,
    load,
    setError
  })
  const { createRecord, addRecord, updateCell, pasteGridCells, deleteRow } = useGridRecordActions({
    tableId,
    fields,
    columns,
    records,
    setRecords,
    setSelectedRecord,
    setTotal,
    setError,
    load,
    refreshActivities
  })
  const { saveConfig, createView, updateFieldWidth, toggleFieldHidden } = useGridViewActions({
    tableId,
    fields,
    views,
    config,
    currentView,
    setConfig,
    setError,
    load,
    onNavigate: (href) => router.push(href)
  })
  const {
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
  } = useGridTableAccessActions({
    tableId,
    table,
    setTable,
    setBusy,
    setError,
    refreshActivities
  })
  const {
    showImport,
    setShowImport,
    csvText,
    setCsvText,
    importCsv,
    exportCsv
  } = useGridImportExportActions({
    tableId,
    tableName: table?.name,
    currentView,
    setBusy,
    setError,
    load
  })
  const {
    automationRules,
    showAutomations,
    setShowAutomations,
    openAutomations,
    createAutomation,
    toggleAutomation,
    deleteAutomation
  } = useGridAutomationActions({
    tableId,
    setBusy,
    setError,
    refreshActivities
  })
  const {
    formShare,
    formShareUrl,
    showFormShare,
    setShowFormShare,
    openFormShare,
    toggleFormShare,
    copyFormShareUrl
  } = useGridFormShareActions({
    currentView,
    setBusy,
    setError,
    refreshActivities
  })
  const {
    showCreateTable,
    newTableName,
    setNewTableName,
    openCreateTable,
    closeCreateTable,
    createSiblingTable
  } = useGridCreateTableActions({
    table,
    setError,
    onNavigate: (href) => router.push(href)
  })

  const rowVirtualizer = useVirtualizer({
    count: records.length,
    getScrollElement: () => parentRef.current,
    estimateSize: () => (config.rowHeight === "compact" ? 36 : config.rowHeight === "tall" ? 56 : 44),
    overscan: 12
  })

  return (
    <AppShell user={user}>
      <section className="flex h-[calc(100vh-56px)] min-h-[660px] overflow-hidden bg-[#eee9e1]">
        <GridSidebar
          table={table}
          tableId={tableId}
          fields={fields}
          records={records}
          views={views}
          currentView={currentView}
          total={total}
          hiddenCount={hiddenCount}
          activities={activities}
          onCreateView={(type) => void createView(type)}
        />

        <div className="flex min-w-0 flex-1 flex-col">
          <GridToolbar
            table={table}
            baseTables={baseTables}
            tableId={tableId}
            currentView={currentView}
            currentViewType={currentViewType}
            fields={fields}
            config={config}
            visibleFieldCount={columns.length}
            loadedRecords={records.length}
            totalRecords={total}
            busy={busy}
            onRefresh={() => void load()}
            onAddRecord={() => void addRecord()}
            onShowFields={() => setShowFields(true)}
            onOpenAutomations={() => void openAutomations()}
            onOpenAccess={() => {
              const workspaceId = table?.base?.workspace?.id
              if (workspaceId) router.push(`/workspaces/${workspaceId}/permissions?tableId=${tableId}`)
              else setShowAccess(true)
            }}
            onOpenFormShare={() => void openFormShare()}
            onOpenImport={() => setShowImport(true)}
            onExportCsv={() => void exportCsv()}
            onCreateTable={openCreateTable}
            onDraftConfig={setConfig}
            onSaveConfig={(nextConfig) => void saveConfig(nextConfig)}
          />

          {error ? <p className="border-b border-line bg-berry/10 px-4 py-2 text-sm text-berry">{error}</p> : null}

          <GridViewSurface
            scrollRef={parentRef}
            currentViewType={currentViewType}
            records={records}
            fields={fields}
            columns={columns}
            config={config}
            gridTemplateColumns={gridTemplateColumns}
            minGridWidth={minGridWidth}
            totalHeight={rowVirtualizer.getTotalSize()}
            virtualRows={rowVirtualizer.getVirtualItems()}
            relationLookups={relationLookups}
            relationOptionsByField={relationOptionsByField}
            relationLoadingByField={relationLoadingByField}
            totalRecords={total}
            canLoadMoreRecords={canLoadMoreRecords}
            loadingMore={loadingMore}
            busy={busy}
            onAddRecord={() => void addRecord()}
            onCreateRecord={createRecord}
            onUpdateCell={updateCell}
            onPasteCells={(recordIndex, fieldIndex, text) => void pasteGridCells(recordIndex, fieldIndex, text)}
            onOpenRecord={openRecord}
            onDeleteRecord={deleteRow}
            onShowFields={() => setShowFields(true)}
            onLoadMoreRecords={loadMoreRecords}
          />
        </div>
      </section>

      <GridPageOverlays
        selectedRecord={selectedRecord}
        fields={fields}
        comments={comments}
        commentText={commentText}
        commentBusy={commentBusy}
        approvalBusy={approvalBusy}
        relationLookups={relationLookups}
        onCommentTextChange={setCommentText}
        onCreateComment={createComment}
        onDeleteComment={deleteRecordComment}
        onApprovalAction={(action) => void runApprovalAction(action)}
        onCloseRecord={closeRecord}
        showAutomations={showAutomations}
        automationRules={automationRules}
        busy={busy}
        onCreateAutomation={createAutomation}
        onToggleAutomation={toggleAutomation}
        onDeleteAutomation={deleteAutomation}
        onCloseAutomations={() => setShowAutomations(false)}
        showFormShare={showFormShare}
        formShare={formShare}
        formShareUrl={formShareUrl}
        onCopyFormShareUrl={copyFormShareUrl}
        onToggleFormShare={toggleFormShare}
        onCloseFormShare={() => setShowFormShare(false)}
        showAccess={showAccess}
        table={table}
        accessDraft={accessDraft}
        recordScopeDraft={recordScopeDraft}
        recordOwnerFieldIdDraft={recordOwnerFieldIdDraft}
        memberEmail={memberEmail}
        memberRole={memberRole}
        onAccessDraftChange={setAccessDraft}
        onRecordScopeDraftChange={setRecordScopeDraft}
        onRecordOwnerFieldIdDraftChange={setRecordOwnerFieldIdDraft}
        onMemberEmailChange={setMemberEmail}
        onMemberRoleChange={setMemberRole}
        onSaveAccess={saveTableAccess}
        onAddMember={addTableMember}
        onRemoveMember={removeTableMember}
        onCloseAccess={() => setShowAccess(false)}
        showCreateTable={showCreateTable}
        newTableName={newTableName}
        onTableNameChange={setNewTableName}
        onCreateTable={createSiblingTable}
        onCloseCreateTable={closeCreateTable}
        showFields={showFields}
        baseTables={baseTables}
        config={config}
        newField={newField}
        onNewFieldChange={setNewField}
        onCreateField={createField}
        onUpdateFieldSettings={(field, input) => void updateFieldSettings(field, input)}
        onUpdateFieldWidth={updateFieldWidth}
        onToggleFieldHidden={toggleFieldHidden}
        onDeleteField={deleteFieldSetting}
        onCloseFields={() => setShowFields(false)}
        showImport={showImport}
        csvText={csvText}
        onCsvTextChange={setCsvText}
        onImportSubmit={importCsv}
        onCloseImport={() => setShowImport(false)}
      />
    </AppShell>
  )
}
