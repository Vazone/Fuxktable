import "dotenv/config"
import fs from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import { spawnSync } from "node:child_process"
import * as XLSX from "xlsx"

const root = process.cwd()
const tsx = path.join(root, "node_modules", "tsx", "dist", "cli.mjs")
const cli = path.join(root, "src", "cli", "index.ts")

function runJson<T>(args: string[], sessionFile: string): T {
  const result = spawnSync(process.execPath, [tsx, cli, ...args], {
    cwd: root,
    encoding: "utf8",
    env: {
      ...process.env,
      FUXKTABLE_SESSION_FILE: sessionFile
    }
  })
  if (result.status !== 0) {
    throw new Error(`CLI failed: fuxktable ${args.join(" ")}\n${result.stderr}\n${result.stdout}`)
  }
  try {
    return JSON.parse(result.stdout) as T
  } catch (error) {
    throw new Error(`CLI returned non-JSON output: fuxktable ${args.join(" ")}\n${result.stdout}\n${result.stderr}`, { cause: error })
  }
}

function runFailure(args: string[], sessionFile: string, expectedText: string) {
  const result = spawnSync(process.execPath, [tsx, cli, ...args], {
    cwd: root,
    encoding: "utf8",
    env: {
      ...process.env,
      FUXKTABLE_SESSION_FILE: sessionFile
    }
  })
  const output = `${result.stderr}\n${result.stdout}`
  if (result.status === 0) {
    throw new Error(`CLI unexpectedly succeeded: fuxktable ${args.join(" ")}\n${output}`)
  }
  if (!output.includes(expectedText)) {
    throw new Error(`CLI failure did not include ${expectedText}: fuxktable ${args.join(" ")}\n${output}`)
  }
}

async function main() {
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "fuxktable-cli-"))
  const sessionFile = path.join(tempDir, "session.json")
  const secondarySessionFile = path.join(tempDir, "secondary-session.json")
  const outFile = path.join(tempDir, "export.csv")
  const suffix = Date.now()
  const ownerEmail = `cli-${suffix}@example.com`
  const secondaryEmail = `cli-member-${suffix}@example.com`

  runJson(["health"], sessionFile)
  const semantics = runJson<{ stateModels: Array<{ id: string }> }>(["semantics"], sessionFile)
  const templates = runJson<{ templates: Array<{ id: string }> }>(["template", "list"], sessionFile)
  const boot = runJson<{
    workspaceId: string
    baseId: string
    tableId: string
    fields: Array<{ id: string; name: string; type: string }>
    views: Array<{ id: string; name: string; type: string }>
  }>(
    [
      "ai",
      "bootstrap",
      "--email",
      ownerEmail,
      "--password",
      "password123",
      "--workspace",
      "CLI Workspace",
      "--base",
      "CLI Base",
      "--table",
      "CLI Tasks"
    ],
    sessionFile
  )
  runJson(["auth", "register", "--email", secondaryEmail, "--password", "password123", "--name", "CLI Removable Member"], secondarySessionFile)
  runJson(["workspace", "add-member", "--id", boot.workspaceId, "--email", secondaryEmail, "--role", "viewer"], sessionFile)
  const viewTypes = new Set(boot.views.map((view) => view.type))
  for (const type of ["grid", "kanban", "calendar", "gantt", "dashboard", "form"]) {
    if (!viewTypes.has(type)) throw new Error(`Missing default ${type} view from CLI bootstrap`)
  }
  const formView = boot.views.find((view) => view.type === "form")
  if (!formView) throw new Error("Missing form view from CLI bootstrap")
  const privateView = runJson<{ view: { visibility: string } }>(["view", "update", "--id", formView.id, "--visibility", "private"], sessionFile)
  if (privateView.view.visibility !== "private") throw new Error("CLI view visibility update failed")
  const workspaceView = runJson<{ view: { visibility: string } }>(["view", "update", "--id", formView.id, "--visibility", "workspace"], sessionFile)
  if (workspaceView.view.visibility !== "workspace") throw new Error("CLI view visibility restore failed")
  const tableAccess = runJson<{ table: { visibility: string } }>(["table", "access", "--id", boot.tableId, "--visibility", "private"], sessionFile)
  if (tableAccess.table.visibility !== "private") throw new Error("CLI table access update failed")
  const tablePolicies = runJson<{ table: { importPolicy: string; exportPolicy: string; downloadPolicy: string; deletePolicy: string; copyPolicy: string; automationPolicy: string; sharePolicy: string } }>(
    [
      "table",
      "access",
      "--id",
      boot.tableId,
      "--import-policy",
      "managers",
      "--export-policy",
      "managers",
      "--download-policy",
      "managers",
      "--delete-policy",
      "managers",
      "--copy-policy",
      "members",
      "--automation-policy",
      "disabled",
      "--share-policy",
      "disabled"
    ],
    sessionFile
  )
  if (
    tablePolicies.table.importPolicy !== "managers" ||
    tablePolicies.table.exportPolicy !== "managers" ||
    tablePolicies.table.downloadPolicy !== "managers" ||
    tablePolicies.table.deletePolicy !== "managers" ||
    tablePolicies.table.copyPolicy !== "members" ||
    tablePolicies.table.automationPolicy !== "disabled" ||
    tablePolicies.table.sharePolicy !== "disabled"
  ) {
    throw new Error("CLI table import/export/download/delete/copy/automation/share policy update failed")
  }
  runFailure(
    ["automation", "create", "--table-id", boot.tableId, "--name", "Blocked CLI Automation", "--actions", JSON.stringify([{ type: "addComment", body: "blocked" }])],
    sessionFile,
    "FORBIDDEN"
  )
  runJson(
    [
      "table",
      "access",
      "--id",
      boot.tableId,
      "--import-policy",
      "members",
      "--export-policy",
      "members",
      "--download-policy",
      "members",
      "--delete-policy",
      "members",
      "--copy-policy",
      "managers",
      "--automation-policy",
      "managers",
      "--share-policy",
      "managers"
    ],
    sessionFile
  )
  const uploadSource = path.join(tempDir, "cli-attachment.txt")
  const downloadTarget = path.join(tempDir, "cli-attachment-download.txt")
  await fs.writeFile(uploadSource, "CLI attachment content")
  const uploadedFile = runJson<{ file: { id: string; filename: string } }>(["file", "upload", "--workspace-id", boot.workspaceId, "--file", uploadSource, "--mime", "text/plain"], sessionFile)
  const downloadedFile = runJson<{ ok: boolean; bytes: number; contentType?: string | null }>(["file", "download", "--id", uploadedFile.file.id, "--out", downloadTarget], sessionFile)
  if (!downloadedFile.ok || downloadedFile.bytes <= 0 || (await fs.readFile(downloadTarget, "utf8")) !== "CLI attachment content") {
    throw new Error("CLI file download failed")
  }
  runFailure(["table", "member-upsert", "--id", boot.tableId, "--email", ownerEmail, "--role", "viewer"], sessionFile, "At least one table manager is required")
  const tableMember = runJson<{ member: { role: string; user: { email: string } } }>(
    ["table", "member-upsert", "--id", boot.tableId, "--email", ownerEmail, "--role", "manager"],
    sessionFile
  )
  if (tableMember.member.role !== "manager" || tableMember.member.user.email !== ownerEmail) throw new Error("CLI table member upsert failed")
  const removableTableMember = runJson<{ member: { role: string; user: { email: string } } }>(
    ["table", "member-upsert", "--id", boot.tableId, "--email", secondaryEmail, "--role", "viewer"],
    sessionFile
  )
  if (removableTableMember.member.role !== "viewer" || removableTableMember.member.user.email !== secondaryEmail) throw new Error("CLI removable table member upsert failed")
  const removedTableMember = runJson<{ ok: boolean; removed: boolean }>(["table", "member-remove", "--id", boot.tableId, "--email", secondaryEmail], sessionFile)
  if (!removedTableMember.ok || !removedTableMember.removed) throw new Error("CLI table member remove failed")
  const tableAfterMemberRemove = runJson<{ table: { members?: Array<{ user?: { email?: string } }> } }>(["table", "get", "--id", boot.tableId], sessionFile)
  if ((tableAfterMemberRemove.table.members ?? []).some((member) => member.user?.email === secondaryEmail)) throw new Error("CLI table member was not removed")
  const installedTemplate = runJson<{ installation: { app: { id: string; pages: Array<{ blocks: unknown[] }> }; base: { id: string } } }>(
    ["template", "install", "--workspace-id", boot.workspaceId, "--template-id", "crm-sales-suite"],
    sessionFile
  )
  if (!installedTemplate.installation.app?.id) throw new Error("Template install did not create a business app")
  const apps = runJson<{ apps: Array<{ id: string; name: string }> }>(["app", "list", "--workspace-id", boot.workspaceId], sessionFile)
  if (!apps.apps.some((app) => app.id === installedTemplate.installation.app.id)) throw new Error("CLI app list missing installed app")
  const appDetail = runJson<{ app: { pages: Array<{ id: string; blocks: Array<{ id: string; type: string; config: Record<string, unknown> }> }> } }>(
    ["app", "get", "--id", installedTemplate.installation.app.id],
    sessionFile
  )
  const appHomePage = appDetail.app.pages[0]
  if (!appHomePage) throw new Error("Installed app missing home page")
  const appBlocks = appDetail.app.pages.flatMap((page) => page.blocks.map((block) => block.type))
  if (!appBlocks.includes("summary") || !appBlocks.includes("tableList") || !appBlocks.includes("dashboard") || !appBlocks.includes("recordList")) {
    throw new Error("Installed app home page missing expected blocks")
  }
  const defaultRecordListBlock = appDetail.app.pages.flatMap((page) => page.blocks).find((block) => block.type === "recordList")
  if (!defaultRecordListBlock?.config.tableId || defaultRecordListBlock.config.limit !== 5) throw new Error("Installed app record list block was not normalized")
  const appDashboard = runJson<{ totals: { tableCount: number; recordCount: number } }>(["app", "dashboard", "--id", installedTemplate.installation.app.id], sessionFile)
  if (appDashboard.totals.tableCount < 1) throw new Error("CLI app dashboard failed")
  const appDashboardPolicy = runJson<{ app: { dashboardPolicy: string } }>(["app", "access", "--id", installedTemplate.installation.app.id, "--dashboard-policy", "managers"], sessionFile)
  if (appDashboardPolicy.app.dashboardPolicy !== "managers") throw new Error("CLI app dashboard policy update failed")
  runJson(["app", "access", "--id", installedTemplate.installation.app.id, "--dashboard-policy", "members"], sessionFile)
  const appAccess = runJson<{ app: { visibility: string } }>(["app", "access", "--id", installedTemplate.installation.app.id, "--visibility", "private"], sessionFile)
  if (appAccess.app.visibility !== "private") throw new Error("CLI app access update failed")
  const appPageCopyPolicy = runJson<{ app: { pageCopyPolicy: string } }>(["app", "access", "--id", installedTemplate.installation.app.id, "--page-copy-policy", "disabled"], sessionFile)
  if (appPageCopyPolicy.app.pageCopyPolicy !== "disabled") throw new Error("CLI app page copy policy update failed")
  runFailure(["app", "member-upsert", "--id", installedTemplate.installation.app.id, "--email", ownerEmail, "--role", "viewer"], sessionFile, "At least one app manager is required")
  const appMember = runJson<{ member: { role: string; user: { email: string } } }>(
    ["app", "member-upsert", "--id", installedTemplate.installation.app.id, "--email", ownerEmail, "--role", "manager"],
    sessionFile
  )
  if (appMember.member.role !== "manager" || appMember.member.user.email !== ownerEmail) throw new Error("CLI app member upsert failed")
  const removableAppMember = runJson<{ member: { role: string; user: { email: string } } }>(
    ["app", "member-upsert", "--id", installedTemplate.installation.app.id, "--email", secondaryEmail, "--role", "viewer"],
    sessionFile
  )
  if (removableAppMember.member.role !== "viewer" || removableAppMember.member.user.email !== secondaryEmail) throw new Error("CLI removable app member upsert failed")
  const removedAppMember = runJson<{ ok: boolean; removed: boolean }>(["app", "member-remove", "--id", installedTemplate.installation.app.id, "--email", secondaryEmail], sessionFile)
  if (!removedAppMember.ok || !removedAppMember.removed) throw new Error("CLI app member remove failed")
  const appAfterMemberRemove = runJson<{ app: { members?: Array<{ user?: { email?: string } }> } }>(["app", "get", "--id", installedTemplate.installation.app.id], sessionFile)
  if ((appAfterMemberRemove.app.members ?? []).some((member) => member.user?.email === secondaryEmail)) throw new Error("CLI app member was not removed")
  const removableWorkspaceTableMember = runJson<{ member: { role: string; user: { email: string } } }>(
    ["table", "member-upsert", "--id", boot.tableId, "--email", secondaryEmail, "--role", "viewer"],
    sessionFile
  )
  if (removableWorkspaceTableMember.member.user.email !== secondaryEmail) throw new Error("CLI workspace removal table setup failed")
  const removableWorkspaceAppMember = runJson<{ member: { role: string; user: { email: string } } }>(
    ["app", "member-upsert", "--id", installedTemplate.installation.app.id, "--email", secondaryEmail, "--role", "viewer"],
    sessionFile
  )
  if (removableWorkspaceAppMember.member.user.email !== secondaryEmail) throw new Error("CLI workspace removal app setup failed")
  const removedWorkspaceMember = runJson<{ ok: boolean; removed: boolean }>(["workspace", "remove-member", "--id", boot.workspaceId, "--email", secondaryEmail], sessionFile)
  if (!removedWorkspaceMember.ok || !removedWorkspaceMember.removed) throw new Error("CLI workspace member remove failed")
  const workspaceAfterMemberRemove = runJson<{ workspace: { members?: Array<{ user?: { email?: string } }> } }>(["workspace", "get", "--id", boot.workspaceId], sessionFile)
  if ((workspaceAfterMemberRemove.workspace.members ?? []).some((member) => member.user?.email === secondaryEmail)) {
    throw new Error("CLI workspace member was not removed")
  }
  const tableAfterWorkspaceMemberRemove = runJson<{ table: { members?: Array<{ user?: { email?: string } }> } }>(["table", "get", "--id", boot.tableId], sessionFile)
  if ((tableAfterWorkspaceMemberRemove.table.members ?? []).some((member) => member.user?.email === secondaryEmail)) {
    throw new Error("CLI workspace member removal did not clear table grants")
  }
  const appAfterWorkspaceMemberRemove = runJson<{ app: { members?: Array<{ user?: { email?: string } }> } }>(["app", "get", "--id", installedTemplate.installation.app.id], sessionFile)
  if ((appAfterWorkspaceMemberRemove.app.members ?? []).some((member) => member.user?.email === secondaryEmail)) {
    throw new Error("CLI workspace member removal did not clear app grants")
  }
  const cliPage = runJson<{ page: { id: string; name: string; icon?: string | null; sortOrder: number; blocks: Array<{ type: string }> } }>(
    ["app", "page-create", "--app-id", installedTemplate.installation.app.id, "--name", "CLI Operations", "--icon", "运", "--template", "records"],
    sessionFile
  )
  if (!cliPage.page.id || cliPage.page.name !== "CLI Operations") throw new Error("CLI app page create failed")
  const cliPageBlockTypes = cliPage.page.blocks.map((block) => block.type)
  if (!cliPageBlockTypes.includes("recordList") || !cliPageBlockTypes.includes("tableList") || !cliPageBlockTypes.includes("quickLinks")) {
    throw new Error("CLI app page template failed")
  }
  const cliUpdatedPage = runJson<{ page: { id: string; name: string; icon?: string | null; sortOrder: number } }>(
    ["app", "page-update", "--id", cliPage.page.id, "--name", "CLI Operations Updated", "--icon", "改", "--order", "500"],
    sessionFile
  )
  if (cliUpdatedPage.page.name !== "CLI Operations Updated" || cliUpdatedPage.page.icon !== "改" || cliUpdatedPage.page.sortOrder !== 500) {
    throw new Error("CLI app page update failed")
  }
  const cliPageBlock = runJson<{ block: { id: string; type: string; config: { body?: string } } }>(
    ["app", "block-create", "--page-id", cliPage.page.id, "--type", "text", "--title", "CLI Page Note", "--config", JSON.stringify({ body: "CLI secondary page note" })],
    sessionFile
  )
  if (cliPageBlock.block.type !== "text" || cliPageBlock.block.config.body !== "CLI secondary page note") throw new Error("CLI app page block create failed")
  const appAfterPageCreate = runJson<{ app: { pages: Array<{ id: string; blocks: Array<{ id: string }> }> } }>(["app", "get", "--id", installedTemplate.installation.app.id], sessionFile)
  if (!appAfterPageCreate.app.pages.some((page) => page.id === cliPage.page.id && page.blocks.some((block) => block.id === cliPageBlock.block.id))) {
    throw new Error("CLI app page detail failed")
  }
  runFailure(["app", "page-duplicate", "--id", cliPage.page.id, "--name", "CLI Blocked Page Copy"], sessionFile, "FORBIDDEN")
  const restoredAppPageCopyPolicy = runJson<{ app: { pageCopyPolicy: string } }>(["app", "access", "--id", installedTemplate.installation.app.id, "--page-copy-policy", "managers"], sessionFile)
  if (restoredAppPageCopyPolicy.app.pageCopyPolicy !== "managers") throw new Error("CLI app page copy policy restore failed")
  const cliDuplicatedPage = runJson<{ page: { id: string; name: string; blocks: Array<{ type: string }> } }>(
    ["app", "page-duplicate", "--id", cliPage.page.id, "--name", "CLI Operations Copy", "--icon", "复"],
    sessionFile
  )
  const cliDuplicatedPageBlockTypes = cliDuplicatedPage.page.blocks.map((block) => block.type)
  if (
    cliDuplicatedPage.page.name !== "CLI Operations Copy" ||
    !cliDuplicatedPageBlockTypes.includes("recordList") ||
    !cliDuplicatedPageBlockTypes.includes("text") ||
    cliDuplicatedPage.page.blocks.length !== cliPage.page.blocks.length + 1
  ) {
    throw new Error("CLI app page duplicate failed")
  }
  runJson(["app", "page-delete", "--id", cliDuplicatedPage.page.id], sessionFile)
  runJson(["app", "page-delete", "--id", cliPage.page.id], sessionFile)
  const appAfterPageDelete = runJson<{ app: { pages: Array<{ id: string }> } }>(["app", "get", "--id", installedTemplate.installation.app.id], sessionFile)
  if (appAfterPageDelete.app.pages.some((page) => page.id === cliPage.page.id)) throw new Error("CLI app page delete failed")

  const formApp = runJson<{ app: { id: string; pages: Array<{ id: string; blocks: Array<{ type: string }> }> } }>(
    ["app", "create", "--workspace-id", boot.workspaceId, "--base-id", boot.baseId, "--name", "CLI Form App", "--icon", "F", "--color", "moss"],
    sessionFile
  )
  const formAppHomePage = formApp.app.pages[0]
  if (!formAppHomePage) throw new Error("CLI form app missing home page")
  const appRecordListBlock = runJson<{ block: { id: string; type: string; config: { tableId?: string; limit?: number; width?: string } } }>(
    [
      "app",
      "block-create",
      "--page-id",
      appHomePage.id,
      "--type",
      "recordList",
      "--title",
      "CLI Records",
      "--config",
      JSON.stringify({ tableId: boot.tableId, viewId: boot.views[0]?.id, limit: 4, width: "half" })
    ],
    sessionFile
  )
  if (appRecordListBlock.block.type !== "recordList" || appRecordListBlock.block.config.tableId === boot.tableId || appRecordListBlock.block.config.limit !== 4 || appRecordListBlock.block.config.width !== "half") {
    throw new Error("CLI app record list block create/normalization failed")
  }
  const appFormLinksBlock = runJson<{ block: { id: string; type: string; config: { forms?: Array<{ href?: string; visibility?: string }>; limit?: number; width?: string } } }>(
    [
      "app",
      "block-create",
      "--page-id",
      formAppHomePage.id,
      "--type",
      "formLinks",
      "--title",
      "CLI Forms",
      "--config",
      JSON.stringify({ limit: 3, width: "half" })
    ],
    sessionFile
  )
  if (
    appFormLinksBlock.block.type !== "formLinks" ||
    appFormLinksBlock.block.config.limit !== 3 ||
    appFormLinksBlock.block.config.width !== "half" ||
    !appFormLinksBlock.block.config.forms?.some((form) => form.href === `/tables/${boot.tableId}/views/${formView.id}` && form.visibility === "internal")
  ) {
    throw new Error("CLI app form links block create failed")
  }
  const appTextBlock = runJson<{ block: { id: string; type: string; title?: string | null; config: { body?: string; width?: string } } }>(
    ["app", "block-create", "--page-id", appHomePage.id, "--type", "text", "--title", "CLI Note", "--config", JSON.stringify({ body: "Initial CLI app note", width: "third" })],
    sessionFile
  )
  if (appTextBlock.block.type !== "text" || appTextBlock.block.config.body !== "Initial CLI app note" || appTextBlock.block.config.width !== "third") throw new Error("CLI app block create failed")
  const appUpdatedBlock = runJson<{ block: { id: string; title?: string | null; config: { body?: string; width?: string } } }>(
    ["app", "block-update", "--id", appTextBlock.block.id, "--title", "CLI Note Updated", "--config", JSON.stringify({ body: "Updated CLI app note" }), "--order", "900"],
    sessionFile
  )
  if (appUpdatedBlock.block.title !== "CLI Note Updated" || appUpdatedBlock.block.config.body !== "Updated CLI app note" || appUpdatedBlock.block.config.width !== "third") throw new Error("CLI app block update failed")
  runJson(["app", "block-delete", "--id", appTextBlock.block.id], sessionFile)

  const primary = boot.fields[0]
  const fieldByName = new Map(boot.fields.map((field) => [field.name, field]))
  const statusField = fieldByName.get("状态")
  const startField = fieldByName.get("开始日期")
  const dueField = fieldByName.get("截止日期")
  const doneField = fieldByName.get("完成")
  const privateField = runJson<{ field: { id: string; visibility: string } }>(
    ["field", "create", "--table-id", boot.tableId, "--name", "CLI Internal Cost", "--type", "number", "--visibility", "private"],
    sessionFile
  )
  if (privateField.field.visibility !== "private") throw new Error("CLI private field create failed")
  const ownerField = runJson<{ field: { id: string; type: string } }>(
    ["field", "create", "--table-id", boot.tableId, "--name", "CLI Record Owner", "--type", "user"],
    sessionFile
  )
  if (ownerField.field.type !== "user") throw new Error("CLI owner field create failed")
  const tableRecordScope = runJson<{ table: { recordScope: string; recordOwnerFieldId?: string | null } }>(
    ["table", "access", "--id", boot.tableId, "--record-scope", "ownerField", "--owner-field-id", ownerField.field.id],
    sessionFile
  )
  if (tableRecordScope.table.recordScope !== "ownerField" || tableRecordScope.table.recordOwnerFieldId !== ownerField.field.id) {
    throw new Error("CLI table record scope update failed")
  }
  const cliRecordRule = { operator: "and", conditions: [{ fieldId: primary.id, operator: "equals", value: "CLI Smoke Record" }] }
  const tableRecordFilter = runJson<{ table: { recordScope: string; recordRule: { conditions?: Array<{ fieldId: string; operator: string; value?: unknown }> } } }>(
    ["table", "access", "--id", boot.tableId, "--record-scope", "filter", "--record-rule", JSON.stringify(cliRecordRule)],
    sessionFile
  )
  if (tableRecordFilter.table.recordScope !== "filter" || tableRecordFilter.table.recordRule.conditions?.[0]?.fieldId !== primary.id) {
    throw new Error("CLI table record filter rule update failed")
  }
  runJson(["table", "access", "--id", boot.tableId, "--record-scope", "ownerField", "--owner-field-id", ownerField.field.id], sessionFile)
  const cliRecordRoleRules = { viewer: { recordScope: "workspace" }, editor: { recordScope: "ownerField", recordOwnerFieldId: ownerField.field.id } }
  const tableRecordRoleRules = runJson<{ table: { recordRoleRules: Record<string, { recordScope: string; recordOwnerFieldId?: string | null }> } }>(
    ["table", "access", "--id", boot.tableId, "--record-role-rules", JSON.stringify(cliRecordRoleRules)],
    sessionFile
  )
  if (tableRecordRoleRules.table.recordRoleRules.viewer?.recordScope !== "workspace" || tableRecordRoleRules.table.recordRoleRules.editor?.recordOwnerFieldId !== ownerField.field.id) {
    throw new Error("CLI table record role rules update failed")
  }
  const publicField = runJson<{ field: { id: string; visibility: string } }>(
    ["field", "update", "--id", privateField.field.id, "--visibility", "workspace"],
    sessionFile
  )
  if (publicField.field.visibility !== "workspace") throw new Error("CLI field visibility update failed")
  const fieldRoleMatrix = runJson<{ field: { id: string; rolePolicies: Array<{ role: string; canRead: boolean; canUpdate: boolean; canManage: boolean }> } }>(
    ["field", "update", "--id", privateField.field.id, "--read-roles", "editor,manager", "--update-roles", "manager", "--manage-roles", "manager"],
    sessionFile
  )
  if (
    !fieldRoleMatrix.field.rolePolicies.some((policy) => policy.role === "editor" && policy.canRead && !policy.canUpdate) ||
    !fieldRoleMatrix.field.rolePolicies.some((policy) => policy.role === "manager" && policy.canRead && policy.canUpdate && policy.canManage) ||
    fieldRoleMatrix.field.rolePolicies.some((policy) => policy.role === "viewer" && policy.canRead)
  ) {
    throw new Error("CLI field role matrix update failed")
  }
  const approvalField = runJson<{ field: { id: string; config: { options?: Array<{ id: string; label: string }> } } }>(
    [
      "field",
      "create",
      "--table-id",
      boot.tableId,
      "--name",
      "CLI Approval",
      "--type",
      "singleSelect",
      "--options",
      "草稿,审批中,已通过,已驳回",
      "--role",
      "approvalState",
      "--state-model",
      "approvalState"
    ],
    sessionFile
  )
  const approvalOptions = new Map((approvalField.field.config.options ?? []).map((option) => [option.label, option.id]))
  if (!approvalOptions.get("审批中") || !approvalOptions.get("已通过")) throw new Error("CLI approval field create failed")
  const approvalApp = runJson<{ app: { id: string; pages: Array<{ blocks: Array<{ type: string }> }> } }>(
    [
      "app",
      "create",
      "--workspace-id",
      boot.workspaceId,
      "--base-id",
      boot.baseId,
      "--name",
      "CLI Approval App",
      "--icon",
      "A",
      "--color",
      "berry",
      "--description",
      "CLI approval workflow smoke app"
    ],
    sessionFile
  )
  if (!approvalApp.app.pages.flatMap((page) => page.blocks.map((block) => block.type)).includes("workflowInbox")) {
    throw new Error("CLI app create did not include workflow inbox block")
  }
  const automationActions = [
    { type: "addComment", body: "CLI auto comment for {{名称}}" },
    { type: "notify", title: "CLI notify {{名称}}", body: "Automation notification for {{tableName}}" },
    ...(doneField ? [{ type: "updateRecord", values: { [doneField.id]: true } }] : [])
  ]
  const automation = runJson<{ rule: { id: string } }>(
    [
      "automation",
      "create",
      "--table-id",
      boot.tableId,
      "--name",
      "CLI Smoke Automation",
      "--conditions",
      JSON.stringify({ operator: "and", conditions: [{ fieldId: primary.id, operator: "equals", value: "CLI Smoke Record" }] }),
      "--actions",
      JSON.stringify(automationActions)
    ],
    sessionFile
  )
  const record = runJson<{ record: { id: string } }>(
    ["record", "create", "--table-id", boot.tableId, "--values", JSON.stringify({ [primary.id]: "CLI Smoke Record" })],
    sessionFile
  )
  const submittedApproval = runJson<{ record: { version: number; values: Record<string, unknown> } }>(
    ["workflow", "submit", "--record-id", record.record.id, "--comment", "Ready for approval"],
    sessionFile
  )
  if (submittedApproval.record.values[approvalField.field.id] !== approvalOptions.get("审批中")) {
    throw new Error("CLI workflow submit failed")
  }
  const workflowInbox = runJson<{ items: Array<{ recordId: string }>; total: number }>(
    ["workflow", "inbox", "--app-id", approvalApp.app.id, "--limit", "5"],
    sessionFile
  )
  if (!workflowInbox.items.some((item) => item.recordId === record.record.id)) throw new Error("CLI workflow inbox missing submitted record")
  const taskList = runJson<{ items: Array<{ recordId: string }>; total: number }>(
    ["task", "list", "--app-id", approvalApp.app.id, "--limit", "5"],
    sessionFile
  )
  if (!taskList.items.some((item) => item.recordId === record.record.id)) throw new Error("CLI task list missing submitted record")
  const approvedApproval = runJson<{ record: { values: Record<string, unknown> } }>(
    ["workflow", "approve", "--record-id", record.record.id, "--record-version", String(submittedApproval.record.version)],
    sessionFile
  )
  if (approvedApproval.record.values[approvalField.field.id] !== approvalOptions.get("已通过")) {
    throw new Error("CLI workflow approve failed")
  }
  runJson(["comment", "create", "--record-id", record.record.id, "--body", "CLI smoke comment"], sessionFile)
  const comments = runJson<{ comments: Array<{ body: string }> }>(["comment", "list", "--record-id", record.record.id], sessionFile)
  if (!comments.comments.some((comment) => comment.body === "CLI smoke comment")) throw new Error("CLI comment list missing created comment")
  if (!comments.comments.some((comment) => comment.body === "CLI auto comment for CLI Smoke Record")) throw new Error("CLI automation comment missing")
  const share = runJson<{ share: { token: string } }>(
    ["form-share", "create", "--view-id", formView.id, "--title", "CLI Public Form", "--submit-label", "Send"],
    sessionFile
  )
  const publicForm = runJson<{ share: { title: string }; fields: Array<{ id: string }> }>(["form-share", "public-get", "--token", share.share.token], sessionFile)
  if (publicForm.share.title !== "CLI Public Form") throw new Error("CLI public form title not loaded")
  runJson(["form-share", "submit", "--token", share.share.token, "--values", JSON.stringify({ [primary.id]: "CLI Public Record" })], sessionFile)
  runJson(
    [
      "view",
      "create",
      "--table-id",
      boot.tableId,
      "--name",
      "CLI Dashboard",
      "--type",
      "dashboard",
      "--group-field-id",
      statusField?.id ?? primary.id
    ],
    sessionFile
  )
  runJson(
    [
      "view",
      "create",
      "--table-id",
      boot.tableId,
      "--name",
      "CLI Gantt",
      "--type",
      "gantt",
      "--start-field-id",
      startField?.id ?? primary.id,
      "--end-field-id",
      dueField?.id ?? primary.id,
      "--title-field-id",
      primary.id
    ],
    sessionFile
  )

  const workbook = XLSX.utils.book_new()
  const sheet = XLSX.utils.json_to_sheet([
    { 名称: "CLI Excel Record", 状态: "进行中", 开始日期: "2026-06-01", 截止日期: "2026-06-15", 完成: "TRUE" }
  ])
  XLSX.utils.book_append_sheet(workbook, sheet, "Tasks")
  const workbookFile = path.join(tempDir, "tasks.xlsx")
  await fs.writeFile(workbookFile, XLSX.write(workbook, { type: "buffer", bookType: "xlsx" }) as Buffer)
  const importResult = runJson<{ result: { success: number; failed: number } }>(
    ["import", "excel", "--table-id", boot.tableId, "--file", workbookFile],
    sessionFile
  )
  if (importResult.result.success !== 1 || importResult.result.failed !== 0) throw new Error("CLI Excel import failed")

  const batchFile = path.join(tempDir, "batch-records.json")
  await fs.writeFile(batchFile, JSON.stringify([{ [primary.id]: "CLI Batch A" }, { [primary.id]: "CLI Batch B" }]))
  const batchCreated = runJson<{ count: number; records: Array<{ id: string }> }>(
    ["record", "batch-create", "--table-id", boot.tableId, "--records", `@${batchFile}`],
    sessionFile
  )
  if (batchCreated.count !== 2) throw new Error("CLI batch create count mismatch")
  runJson(
    [
      "record",
      "batch-update",
      "--table-id",
      boot.tableId,
      "--records",
      JSON.stringify(batchCreated.records.map((record, index) => ({ id: record.id, values: { [primary.id]: `CLI Batch Updated ${index + 1}` } })))
    ],
    sessionFile
  )
  runJson(["record", "batch-delete", "--table-id", boot.tableId, "--ids", batchCreated.records[1].id], sessionFile)

  const list = runJson<{ total: number; items: Array<{ values: Record<string, unknown> }> }>(
    ["record", "list", "--table-id", boot.tableId, "--view-id", boot.views[0].id],
    sessionFile
  )
  const imported = list.items.find((item) => item.values[primary.id] === "CLI Excel Record")
  const automated = list.items.find((item) => item.values[primary.id] === "CLI Smoke Record")
  const publicRecord = list.items.find((item) => item.values[primary.id] === "CLI Public Record")
  const batchRecord = list.items.find((item) => item.values[primary.id] === "CLI Batch Updated 1")
  const deletedBatchRecord = list.items.find((item) => item.values[primary.id] === "CLI Batch Updated 2")
  if (!imported) throw new Error("CLI Excel imported record not found")
  if (!automated) throw new Error("CLI automated record not found")
  if (!publicRecord) throw new Error("CLI public form submission record not found")
  if (!batchRecord) throw new Error("CLI batch-updated record not found")
  if (deletedBatchRecord) throw new Error("CLI batch-deleted record was still returned")
  if (statusField && imported.values[statusField.id] !== "doing") throw new Error("CLI Excel status label was not normalized")
  if (doneField && imported.values[doneField.id] !== true) throw new Error("CLI Excel checkbox was not normalized")
  if (doneField && automated.values[doneField.id] !== true) throw new Error("CLI automation did not update the record")
  const automationRules = runJson<{ rules: Array<{ id: string }> }>(["automation", "list", "--table-id", boot.tableId], sessionFile)
  if (!automationRules.rules.some((rule) => rule.id === automation.rule.id)) throw new Error("CLI automation list missing created rule")
  const automationRuns = runJson<{ total: number; runs: Array<{ status: string }> }>(["automation", "runs", "--id", automation.rule.id], sessionFile)
  if (!automationRuns.runs.some((run) => run.status === "success")) throw new Error("CLI automation run history missing success")
  const notifications = runJson<{ total: number; unread: number; items: Array<{ id: string; title: string }> }>(
    ["notification", "list", "--page-size", "20"],
    sessionFile
  )
  const notification = notifications.items.find((item) => item.title === "CLI notify CLI Smoke Record")
  if (!notification) throw new Error("CLI notification list missing automation notification")
  if (notifications.unread < 1) throw new Error("CLI notification unread count was not updated")
  runJson(["notification", "read", "--id", notification.id], sessionFile)
  const activities = runJson<{ total: number; items: Array<{ action: string }> }>(
    ["activity", "list", "--table-id", boot.tableId, "--page-size", "20"],
    sessionFile
  )
  const actions = new Set(activities.items.map((activity) => activity.action))
  if (!actions.has("record.created")) throw new Error("CLI activity list missing record.created")
  if (!actions.has("comment.created")) throw new Error("CLI activity list missing comment.created")
  if (!actions.has("automation.created")) throw new Error("CLI activity list missing automation.created")
  if (!actions.has("automation.run.completed")) throw new Error("CLI activity list missing automation.run.completed")
  if (!actions.has("form.submitted")) throw new Error("CLI activity list missing form.submitted")
  if (!actions.has("record.batch.created")) throw new Error("CLI activity list missing record.batch.created")
  if (!actions.has("record.batch.updated")) throw new Error("CLI activity list missing record.batch.updated")
  if (!actions.has("record.batch.deleted")) throw new Error("CLI activity list missing record.batch.deleted")
  if (!actions.has("import.excel.completed")) throw new Error("CLI activity list missing import.excel.completed")
  runJson(["view", "export", "--id", boot.views[0].id, "--out", outFile], sessionFile)
  const csv = await fs.readFile(outFile, "utf8")

  console.log(
    JSON.stringify(
      {
        status: "ok",
        stateModels: semantics.stateModels.length,
        templates: templates.templates.length,
        apps: apps.apps.length,
        workspaceId: boot.workspaceId,
        baseId: boot.baseId,
        tableId: boot.tableId,
        recordId: record.record.id,
        comments: comments.comments.length,
        automations: automationRules.rules.length,
        automationRuns: automationRuns.total,
        appDashboard: "ok",
        appDashboardPolicy: "ok",
        appBlockEditor: "ok",
        appRecordListBlock: "ok",
        appAccessControl: "ok",
        tableAccessControl: "ok",
        memberRemoval: "ok",
        workspaceMemberRemoval: "ok",
        fieldVisibility: "ok",
        fieldRoleMatrix: "ok",
        viewVisibility: "ok",
        recordFilterRule: "ok",
        recordOwnerScope: "ok",
        workflowCli: "ok",
        taskCli: "ok",
        publicForm: share.share.token,
        notifications: notifications.total,
        total: list.total,
        activities: activities.total,
        views: boot.views.length,
        exportedBytes: Buffer.byteLength(csv)
      },
      null,
      2
    )
  )
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
