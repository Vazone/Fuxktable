#!/usr/bin/env node
import "dotenv/config"
import fs from "node:fs/promises"
import path from "node:path"
import { Command } from "commander"
import { CliClient, CliError, type CliUser } from "./client"
import { clearSession, defaultSessionFile, readSession } from "./session"
import { parseJson, parseSelectOptions, printJson, readOptionValue, readTextInput, writeTextOutput } from "./utils"
import { APP_NAME, APP_SLUG } from "../lib/brand"

const program = new Command()

function client() {
  const options = program.opts()
  return new CliClient(String(options.url), String(options.session))
}

function fail(error: unknown) {
  const payload =
    error instanceof CliError
      ? { ok: false, error: { message: error.message, status: error.status, payload: error.payload } }
      : { ok: false, error: { message: error instanceof Error ? error.message : String(error) } }
  process.stderr.write(`${JSON.stringify(payload, null, 2)}\n`)
  process.exitCode = 1
}

function run<T>(action: (options: T) => Promise<void>) {
  return (options: T) => {
    action(options).catch(fail)
  }
}

function isObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value))
}

function parseCreateRecordBatch(value: string) {
  const parsed = parseJson<unknown>(value, [])
  if (!Array.isArray(parsed)) throw new Error("--records must be a JSON array")
  return parsed.map((item) => (isObject(item) && isObject(item.values) ? item : { values: item }))
}

function parseIds(value: string) {
  const resolved = readOptionValue(value) ?? ""
  if (resolved.trim().startsWith("[")) {
    const parsed = parseJson<unknown>(resolved, [])
    if (!Array.isArray(parsed) || parsed.some((item) => typeof item !== "string")) throw new Error("--ids JSON must be an array of strings")
    return parsed
  }
  return resolved
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean)
}

function parseFieldRoles(value?: string, optionName = "roles") {
  if (value === undefined) return undefined
  const resolved = readOptionValue(value) ?? ""
  if (["legacy", "inherit", "default"].includes(resolved.trim())) return null
  if (resolved.trim().startsWith("[")) {
    const parsed = parseJson<unknown>(resolved, [])
    if (!Array.isArray(parsed) || parsed.some((item) => typeof item !== "string")) throw new Error(`--${optionName} JSON must be an array of strings`)
    return parsed
  }
  return resolved
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean)
}

program
  .name(APP_SLUG)
  .description(`AI-friendly CLI for ${APP_NAME}. Commands are non-interactive and JSON-first.`)
  .version("0.1.0")
  .option("--url <url>", `${APP_NAME} app URL`, process.env.APP_URL ?? "http://localhost:3000")
  .option("--session <path>", "Session file", defaultSessionFile())

program.command("health").description("Check app liveness").action(run(async () => printJson(await client().request("GET", "/api/health"))))
program.command("ready").description("Check database/storage readiness").action(run(async () => printJson(await client().request("GET", "/api/ready"))))
program.command("version-info").description("Show server version").action(run(async () => printJson(await client().request("GET", "/api/version"))))
program.command("semantics").description("List universal field value types, formats, roles and state models").action(run(async () => printJson(await client().request("GET", "/api/field-semantics"))))

const config = program.command("config").description("Inspect local CLI config")
config.command("show").description("Show current session metadata").action(
  run(async () => {
    const sessionFile = String(program.opts().session)
    printJson({ sessionFile, session: await readSession(sessionFile) })
  })
)
config.command("reset").description("Delete local session file").action(
  run(async () => {
    await clearSession(String(program.opts().session))
    printJson({ ok: true })
  })
)

const auth = program.command("auth").description("Authentication commands")
auth.command("register").requiredOption("--email <email>").requiredOption("--password <password>").requiredOption("--name <name>").description("Register and save session").action(
  run(async (options: { email: string; password: string; name: string }) => {
    const api = client()
    const result = await api.request<{ user: CliUser }>("POST", "/api/auth/register", options)
    await api.saveAuth(api.lastCookie, result.user)
    printJson(result)
  })
)
auth.command("login").requiredOption("--email <email>").requiredOption("--password <password>").description("Login and save session").action(
  run(async (options: { email: string; password: string }) => {
    const api = client()
    const result = await api.request<{ user: CliUser }>("POST", "/api/auth/login", options)
    await api.saveAuth(api.lastCookie, result.user)
    printJson(result)
  })
)
auth.command("me").description("Show current user").action(run(async () => printJson(await client().request("GET", "/api/auth/me"))))
auth.command("logout").description("Logout and delete local session").action(
  run(async () => {
    const result = await client().request("POST", "/api/auth/logout", {})
    await clearSession(String(program.opts().session))
    printJson(result)
  })
)

const workspace = program.command("workspace").description("Workspace commands")
workspace.command("list").description("List workspaces").action(run(async () => printJson(await client().request("GET", "/api/workspaces"))))
workspace.command("create").requiredOption("--name <name>").option("--icon <icon>").description("Create workspace").action(
  run(async (options: { name: string; icon?: string }) => printJson(await client().request("POST", "/api/workspaces", options)))
)
workspace.command("get").requiredOption("--id <workspaceId>").description("Get workspace detail").action(
  run(async (options: { id: string }) => printJson(await client().request("GET", `/api/workspaces/${options.id}`)))
)
workspace.command("add-member").requiredOption("--id <workspaceId>").requiredOption("--email <email>").option("--role <role>", "admin|editor|viewer", "viewer").description("Add or update a workspace member").action(
  run(async (options: { id: string; email: string; role: string }) =>
    printJson(await client().request("POST", `/api/workspaces/${options.id}/members`, { email: options.email, role: options.role }))
  )
)
workspace.command("remove-member").requiredOption("--id <workspaceId>").requiredOption("--email <email>").description("Remove a workspace member and clear nested app/table grants").action(
  run(async (options: { id: string; email: string }) =>
    printJson(await client().request("DELETE", `/api/workspaces/${options.id}/members`, { email: options.email }))
  )
)

const app = program.command("app").description("Business app commands")
app.command("list").requiredOption("--workspace-id <workspaceId>").description("List business apps in a workspace").action(
  run(async (options: { workspaceId: string }) => printJson(await client().request("GET", `/api/workspaces/${options.workspaceId}/apps`)))
)
app.command("create").requiredOption("--workspace-id <workspaceId>").requiredOption("--name <name>").option("--base-id <baseId>").option("--icon <icon>").option("--color <color>").option("--description <description>").description("Create a business app for a workspace/base").action(
  run(async (options: { workspaceId: string; name: string; baseId?: string; icon?: string; color?: string; description?: string }) =>
    printJson(
      await client().request("POST", `/api/workspaces/${options.workspaceId}/apps`, {
        baseId: options.baseId,
        name: options.name,
        icon: options.icon,
        color: options.color,
        description: options.description
      })
    )
  )
)
app.command("get").requiredOption("--id <appId>").description("Get business app home pages and blocks").action(
  run(async (options: { id: string }) => printJson(await client().request("GET", `/api/apps/${options.id}`)))
)
app.command("dashboard").requiredOption("--id <appId>").option("--limit <limit>", "Table summary limit", "6").description("Get business app dashboard summary").action(
  run(async (options: { id: string; limit: string }) =>
    printJson(await client().request("GET", `/api/apps/${options.id}/dashboard?limit=${encodeURIComponent(options.limit)}`))
  )
)
app.command("access").requiredOption("--id <appId>").option("--visibility <visibility>", "workspace|private").option("--dashboard-policy <policy>", "members|managers|disabled").option("--page-copy-policy <policy>", "managers|disabled").description("Update business app visibility, dashboard policy and page copy policy").action(
  run(async (options: { id: string; visibility?: string; dashboardPolicy?: string; pageCopyPolicy?: string }) => {
    if (!options.visibility && !options.dashboardPolicy && !options.pageCopyPolicy) throw new Error("Provide --visibility, --dashboard-policy or --page-copy-policy")
    printJson(
      await client().request("PATCH", `/api/apps/${options.id}/access`, {
        visibility: options.visibility,
        dashboardPolicy: options.dashboardPolicy,
        pageCopyPolicy: options.pageCopyPolicy
      })
    )
  })
)
app.command("member-upsert").requiredOption("--id <appId>").requiredOption("--email <email>").option("--role <role>", "manager|editor|viewer", "viewer").description("Add or update a business app member").action(
  run(async (options: { id: string; email: string; role: string }) =>
    printJson(await client().request("POST", `/api/apps/${options.id}/members`, { email: options.email, role: options.role }))
  )
)
app.command("member-remove").requiredOption("--id <appId>").requiredOption("--email <email>").description("Remove a business app member").action(
  run(async (options: { id: string; email: string }) =>
    printJson(await client().request("DELETE", `/api/apps/${options.id}/members`, { email: options.email }))
  )
)
app.command("page-create").requiredOption("--app-id <appId>").requiredOption("--name <name>").option("--icon <icon>").option("--template <template>", "overview|records|workflow|blank", "overview").description("Create an app page").action(
  run(async (options: { appId: string; name: string; icon?: string; template: string }) =>
    printJson(await client().request("POST", `/api/apps/${options.appId}/pages`, { name: options.name, icon: options.icon, template: options.template }))
  )
)
app.command("page-update").requiredOption("--id <pageId>").option("--name <name>").option("--icon <icon>").option("--order <number>").description("Update an app page").action(
  run(async (options: { id: string; name?: string; icon?: string; order?: string }) =>
    printJson(
      await client().request("PATCH", `/api/app-pages/${options.id}`, {
        name: options.name,
        icon: options.icon,
        sortOrder: options.order ? Number(options.order) : undefined
      })
    )
  )
)
app.command("page-duplicate").requiredOption("--id <pageId>").option("--name <name>").option("--icon <icon>").description("Duplicate an app page with its blocks").action(
  run(async (options: { id: string; name?: string; icon?: string }) =>
    printJson(await client().request("POST", `/api/app-pages/${options.id}/duplicate`, { name: options.name, icon: options.icon }))
  )
)
app.command("page-delete").requiredOption("--id <pageId>").description("Delete an app page").action(
  run(async (options: { id: string }) => printJson(await client().request("DELETE", `/api/app-pages/${options.id}`)))
)
app.command("block-create").requiredOption("--page-id <pageId>").requiredOption("--type <type>", "summary|tableList|quickLinks|dashboard|recordList|formLinks|activity|workflowInbox|text").option("--title <title>").option("--config <json>", "Block config JSON or @file").description("Create an app page block").action(
  run(async (options: { pageId: string; type: string; title?: string; config?: string }) =>
    printJson(
      await client().request("POST", `/api/app-pages/${options.pageId}/blocks`, {
        type: options.type,
        title: options.title,
        config: parseJson(options.config, {})
      })
    )
  )
)
app.command("block-update").requiredOption("--id <blockId>").option("--title <title>").option("--config <json>", "Block config JSON or @file").option("--order <number>").description("Update an app page block").action(
  run(async (options: { id: string; title?: string; config?: string; order?: string }) =>
    printJson(
      await client().request("PATCH", `/api/app-blocks/${options.id}`, {
        title: options.title,
        config: options.config ? parseJson(options.config, {}) : undefined,
        sortOrder: options.order ? Number(options.order) : undefined
      })
    )
  )
)
app.command("block-delete").requiredOption("--id <blockId>").description("Delete an app page block").action(
  run(async (options: { id: string }) => printJson(await client().request("DELETE", `/api/app-blocks/${options.id}`)))
)

const template = program.command("template").description("Business solution template commands")
template.command("list").description("List CRM/OA/ERP/collaboration templates").action(
  run(async () => printJson(await client().request("GET", "/api/templates")))
)
template.command("get").requiredOption("--id <templateId>").description("Get template detail").action(
  run(async (options: { id: string }) => printJson(await client().request("GET", `/api/templates/${options.id}`)))
)
template.command("install").requiredOption("--workspace-id <workspaceId>").requiredOption("--template-id <templateId>").description("Install a solution template into a workspace").action(
  run(async (options: { workspaceId: string; templateId: string }) =>
    printJson(await client().request("POST", `/api/workspaces/${options.workspaceId}/templates/${options.templateId}/install`, {}))
  )
)

const base = program.command("base").description("Base commands")
base.command("list").requiredOption("--workspace-id <workspaceId>").description("List bases in a workspace").action(
  run(async (options: { workspaceId: string }) =>
    printJson(await client().request("GET", `/api/bases?workspaceId=${encodeURIComponent(options.workspaceId)}`))
  )
)
base.command("create").requiredOption("--workspace-id <workspaceId>").requiredOption("--name <name>").option("--icon <icon>").option("--color <color>", "Base color", "moss").description("Create base").action(
  run(async (options: { workspaceId: string; name: string; icon?: string; color?: string }) =>
    printJson(await client().request("POST", "/api/bases", options))
  )
)
base.command("get").requiredOption("--id <baseId>").description("Get base detail").action(
  run(async (options: { id: string }) => printJson(await client().request("GET", `/api/bases/${options.id}`)))
)

const table = program.command("table").description("Table commands")
table.command("create").requiredOption("--base-id <baseId>").requiredOption("--name <name>").option("--icon <icon>").option("--description <description>").description("Create table with default fields and multidimensional views").action(
  run(async (options: { baseId: string; name: string; icon?: string; description?: string }) =>
    printJson(await client().request("POST", "/api/tables", options))
  )
)
table.command("get").requiredOption("--id <tableId>").description("Get table schema and views").action(
  run(async (options: { id: string }) => printJson(await client().request("GET", `/api/tables/${options.id}`)))
)
table.command("access").requiredOption("--id <tableId>").option("--visibility <visibility>", "workspace|private").option("--record-scope <scope>", "workspace|creator|ownerField|filter").option("--owner-field-id <fieldId>", "User field id for ownerField scope").option("--record-rule <json>", "Record filter rule JSON or @file").option("--record-role-rules <json>", "Role-specific record rules JSON or @file").option("--import-policy <policy>", "members|managers|disabled").option("--export-policy <policy>", "members|managers|disabled").option("--download-policy <policy>", "members|managers|disabled").option("--delete-policy <policy>", "members|managers|disabled").option("--copy-policy <policy>", "members|managers|disabled").option("--automation-policy <policy>", "managers|disabled").option("--share-policy <policy>", "managers|disabled").description("Update table access, record scope, role record rules, import policy, export policy, download policy, delete policy, copy policy, automation policy and share policy").action(
  run(async (options: { id: string; visibility?: string; recordScope?: string; ownerFieldId?: string; recordRule?: string; recordRoleRules?: string; importPolicy?: string; exportPolicy?: string; downloadPolicy?: string; deletePolicy?: string; copyPolicy?: string; automationPolicy?: string; sharePolicy?: string }) => {
    if (!options.visibility && !options.recordScope && options.ownerFieldId === undefined && options.recordRule === undefined && options.recordRoleRules === undefined && !options.importPolicy && !options.exportPolicy && !options.downloadPolicy && !options.deletePolicy && !options.copyPolicy && !options.automationPolicy && !options.sharePolicy) {
      throw new Error("Provide --visibility, --record-scope, --owner-field-id, --record-rule, --record-role-rules, --import-policy, --export-policy, --download-policy, --delete-policy, --copy-policy, --automation-policy or --share-policy")
    }
    printJson(
      await client().request("PATCH", `/api/tables/${options.id}/access`, {
        visibility: options.visibility,
        recordScope: options.recordScope,
        recordOwnerFieldId: options.ownerFieldId ?? undefined,
        recordRule: options.recordRule ? parseJson(options.recordRule, {}) : undefined,
        recordRoleRules: options.recordRoleRules ? parseJson(options.recordRoleRules, {}) : undefined,
        importPolicy: options.importPolicy,
        exportPolicy: options.exportPolicy,
        downloadPolicy: options.downloadPolicy,
        deletePolicy: options.deletePolicy,
        copyPolicy: options.copyPolicy,
        automationPolicy: options.automationPolicy,
        sharePolicy: options.sharePolicy
      })
    )
  })
)
table.command("member-upsert").requiredOption("--id <tableId>").requiredOption("--email <email>").option("--role <role>", "manager|editor|viewer", "viewer").description("Add or update a table member").action(
  run(async (options: { id: string; email: string; role: string }) =>
    printJson(await client().request("POST", `/api/tables/${options.id}/members`, { email: options.email, role: options.role }))
  )
)
table.command("member-remove").requiredOption("--id <tableId>").requiredOption("--email <email>").description("Remove a table member").action(
  run(async (options: { id: string; email: string }) =>
    printJson(await client().request("DELETE", `/api/tables/${options.id}/members`, { email: options.email }))
  )
)

const field = program.command("field").description("Field commands")
field.command("create").requiredOption("--table-id <tableId>").requiredOption("--name <name>").requiredOption("--type <type>").option("--config <json>", "Field config JSON or @file").option("--options <labels>", "Comma-separated select option labels").option("--visibility <visibility>", "workspace|private", "workspace").option("--read-roles <roles>", "Comma-separated roles allowed to read: viewer,editor,manager").option("--update-roles <roles>", "Comma-separated roles allowed to edit values").option("--manage-roles <roles>", "Comma-separated roles allowed to manage field policy").option("--value-type <valueType>", "Semantic value type").option("--format <format>", "Semantic display format").option("--role <role>", "Semantic business role").option("--state-model <stateModel>", "Semantic state model id").option("--required", "Mark as required").description("Create field").action(
  run(async (options: { tableId: string; name: string; type: string; config?: string; options?: string; visibility: string; readRoles?: string; updateRoles?: string; manageRoles?: string; valueType?: string; format?: string; role?: string; stateModel?: string; required?: boolean }) => {
    const config = parseJson<Record<string, unknown>>(options.config, {})
    const selectOptions = parseSelectOptions(options.options)
    if (selectOptions) config.options = selectOptions
    if (options.valueType || options.format || options.role || options.stateModel) {
      config.semantic = {
        valueType: options.valueType,
        format: options.format,
        role: options.role,
        stateModel: options.stateModel ? { id: options.stateModel, label: options.stateModel } : undefined
      }
    }
    printJson(
      await client().request("POST", `/api/tables/${options.tableId}/fields`, {
        name: options.name,
        type: options.type,
        config,
        visibility: options.visibility,
        readRoles: parseFieldRoles(options.readRoles, "read-roles") ?? undefined,
        updateRoles: parseFieldRoles(options.updateRoles, "update-roles") ?? undefined,
        manageRoles: parseFieldRoles(options.manageRoles, "manage-roles") ?? undefined,
        isRequired: Boolean(options.required)
      })
    )
  })
)
field.command("update").requiredOption("--id <fieldId>").option("--name <name>").option("--config <json>", "Field config JSON or @file").option("--visibility <visibility>", "workspace|private").option("--read-roles <roles>", "Comma-separated roles, JSON array, @file, or legacy/inherit/default to clear role matrix").option("--update-roles <roles>", "Comma-separated roles allowed to edit values").option("--manage-roles <roles>", "Comma-separated roles allowed to manage field policy").option("--required <boolean>").option("--order <number>").description("Update field").action(
  run(async (options: { id: string; name?: string; config?: string; visibility?: string; readRoles?: string; updateRoles?: string; manageRoles?: string; required?: string; order?: string }) =>
    printJson(
      await client().request("PATCH", `/api/fields/${options.id}`, {
        name: options.name,
        config: options.config ? parseJson(options.config, {}) : undefined,
        visibility: options.visibility,
        readRoles: parseFieldRoles(options.readRoles, "read-roles"),
        updateRoles: parseFieldRoles(options.updateRoles, "update-roles"),
        manageRoles: parseFieldRoles(options.manageRoles, "manage-roles"),
        isRequired: options.required === undefined ? undefined : options.required === "true",
        sortOrder: options.order ? Number(options.order) : undefined
      })
    )
  )
)
field.command("delete").requiredOption("--id <fieldId>").description("Delete field").action(
  run(async (options: { id: string }) => printJson(await client().request("DELETE", `/api/fields/${options.id}`)))
)

const record = program.command("record").description("Record commands")
record.command("list").requiredOption("--table-id <tableId>").option("--view-id <viewId>").option("--page <page>", "Page number", "1").option("--page-size <pageSize>", "Page size", "50").description("List records").action(
  run(async (options: { tableId: string; viewId?: string; page: string; pageSize: string }) => {
    const params = new URLSearchParams({ page: options.page, pageSize: options.pageSize })
    if (options.viewId) params.set("viewId", options.viewId)
    printJson(await client().request("GET", `/api/tables/${options.tableId}/records?${params.toString()}`))
  })
)
record.command("create").requiredOption("--table-id <tableId>").requiredOption("--values <json>", "Values JSON or @file keyed by field id").description("Create record from values JSON keyed by field id").action(
  run(async (options: { tableId: string; values: string }) =>
    printJson(await client().request("POST", `/api/tables/${options.tableId}/records`, { values: parseJson(options.values, {}) }))
  )
)
record.command("batch-create").requiredOption("--table-id <tableId>").requiredOption("--records <json>", "JSON array or @file of values objects or {values} objects; max 100").description("Create records in a batch").action(
  run(async (options: { tableId: string; records: string }) =>
    printJson(await client().request("POST", `/api/tables/${options.tableId}/records/batch-create`, { records: parseCreateRecordBatch(options.records) }))
  )
)
record.command("update").requiredOption("--id <recordId>").requiredOption("--values <json>", "Values JSON or @file keyed by field id").option("--version <version>").description("Update record values").action(
  run(async (options: { id: string; values: string; version?: string }) =>
    printJson(
      await client().request("PATCH", `/api/records/${options.id}`, {
        values: parseJson(options.values, {}),
        version: options.version ? Number(options.version) : undefined
      })
    )
  )
)
record.command("batch-update").requiredOption("--table-id <tableId>").requiredOption("--records <json>", "JSON array or @file of {id, values, version?}; max 100").description("Update records in a batch").action(
  run(async (options: { tableId: string; records: string }) =>
    printJson(
      await client().request("PATCH", `/api/tables/${options.tableId}/records/batch-update`, {
        records: parseJson(options.records, [])
      })
    )
  )
)
record.command("delete").requiredOption("--id <recordId>").description("Delete record").action(
  run(async (options: { id: string }) => printJson(await client().request("DELETE", `/api/records/${options.id}`)))
)
record.command("batch-delete").requiredOption("--table-id <tableId>").requiredOption("--ids <ids>", "Comma-separated ids, JSON array, or @file; max 100").description("Delete records in a batch").action(
  run(async (options: { tableId: string; ids: string }) =>
    printJson(await client().request("DELETE", `/api/tables/${options.tableId}/records/batch-delete`, { ids: parseIds(options.ids) }))
  )
)

const comment = program.command("comment").description("Record comment/collaboration commands")
comment.command("list").requiredOption("--record-id <recordId>").description("List comments on a record").action(
  run(async (options: { recordId: string }) => printJson(await client().request("GET", `/api/records/${options.recordId}/comments`)))
)
comment.command("create").requiredOption("--record-id <recordId>").requiredOption("--body <text>").description("Create a comment on a record").action(
  run(async (options: { recordId: string; body: string }) =>
    printJson(await client().request("POST", `/api/records/${options.recordId}/comments`, { body: options.body }))
  )
)
comment.command("delete").requiredOption("--id <commentId>").description("Delete a comment").action(
  run(async (options: { id: string }) => printJson(await client().request("DELETE", `/api/comments/${options.id}`)))
)

const activity = program.command("activity").description("Activity/audit log commands")
activity.command("list").option("--table-id <tableId>").option("--workspace-id <workspaceId>").option("--page <page>", "Page number", "1").option("--page-size <pageSize>", "Page size", "30").description("List workspace or table activity").action(
  run(async (options: { tableId?: string; workspaceId?: string; page: string; pageSize: string }) => {
    if (!options.tableId && !options.workspaceId) throw new Error("Provide --table-id or --workspace-id")
    const params = new URLSearchParams({ page: options.page, pageSize: options.pageSize })
    const path = options.tableId
      ? `/api/tables/${options.tableId}/activities?${params.toString()}`
      : `/api/workspaces/${options.workspaceId}/activities?${params.toString()}`
    printJson(await client().request("GET", path))
  })
)

const notification = program.command("notification").description("Notification/inbox commands")
notification.command("list").option("--unread-only <boolean>", "Only unread notifications", "false").option("--page <page>", "Page number", "1").option("--page-size <pageSize>", "Page size", "20").description("List current user notifications").action(
  run(async (options: { unreadOnly: string; page: string; pageSize: string }) => {
    const params = new URLSearchParams({ page: options.page, pageSize: options.pageSize, unreadOnly: options.unreadOnly })
    printJson(await client().request("GET", `/api/notifications?${params.toString()}`))
  })
)
notification.command("read").requiredOption("--id <notificationId>").description("Mark a notification as read").action(
  run(async (options: { id: string }) => printJson(await client().request("PATCH", `/api/notifications/${options.id}`, { read: true })))
)
notification.command("unread").requiredOption("--id <notificationId>").description("Mark a notification as unread").action(
  run(async (options: { id: string }) => printJson(await client().request("PATCH", `/api/notifications/${options.id}`, { read: false })))
)
notification.command("read-all").description("Mark all notifications as read").action(
  run(async () => printJson(await client().request("PATCH", "/api/notifications", { read: true })))
)

function approvalPayload(options: { action?: string; recordVersion?: string; comment?: string }, action?: string) {
  return {
    action: action ?? options.action,
    version: options.recordVersion ? Number(options.recordVersion) : undefined,
    comment: options.comment
  }
}

const workflow = program.command("workflow").description("Workflow approval commands")
workflow.command("inbox").requiredOption("--app-id <appId>").option("--limit <limit>", "Inbox item limit", "10").description("List approval inbox items for a business app").action(
  run(async (options: { appId: string; limit: string }) =>
    printJson(await client().request("GET", `/api/apps/${options.appId}/workflow-inbox?limit=${encodeURIComponent(options.limit)}`))
  )
)
workflow.command("transition").requiredOption("--record-id <recordId>").requiredOption("--action <action>", "submit|approve|reject|reopen").option("--record-version <version>", "Optimistic record version").option("--comment <text>").description("Run an approval transition on a record").action(
  run(async (options: { recordId: string; action: string; recordVersion?: string; comment?: string }) =>
    printJson(await client().request("POST", `/api/records/${options.recordId}/approval`, approvalPayload(options)))
  )
)
for (const action of ["submit", "approve", "reject", "reopen"]) {
  workflow.command(action).requiredOption("--record-id <recordId>").option("--record-version <version>", "Optimistic record version").option("--comment <text>").description(`${action} a record approval`).action(
    run(async (options: { recordId: string; recordVersion?: string; comment?: string }) =>
      printJson(await client().request("POST", `/api/records/${options.recordId}/approval`, approvalPayload(options, action)))
    )
  )
}

const task = program.command("task").description("Task inbox shortcuts")
task.command("list").requiredOption("--app-id <appId>").option("--limit <limit>", "Task item limit", "10").description("List pending approval tasks for a business app").action(
  run(async (options: { appId: string; limit: string }) =>
    printJson(await client().request("GET", `/api/apps/${options.appId}/workflow-inbox?limit=${encodeURIComponent(options.limit)}`))
  )
)

const automation = program.command("automation").description("Automation rule commands")
automation.command("list").requiredOption("--table-id <tableId>").description("List automation rules for a table").action(
  run(async (options: { tableId: string }) => printJson(await client().request("GET", `/api/tables/${options.tableId}/automations`)))
)
automation.command("create").requiredOption("--table-id <tableId>").requiredOption("--name <name>").option("--trigger <trigger>", "record.created|record.updated", "record.created").option("--conditions <json>", "Filter conditions JSON or @file").requiredOption("--actions <json>", "Automation actions JSON array or @file").option("--disabled", "Create disabled").description("Create automation rule").action(
  run(async (options: { tableId: string; name: string; trigger: string; conditions?: string; actions: string; disabled?: boolean }) =>
    printJson(
      await client().request("POST", `/api/tables/${options.tableId}/automations`, {
        name: options.name,
        trigger: options.trigger,
        conditions: parseJson(options.conditions, { operator: "and", conditions: [] }),
        actions: parseJson(options.actions, []),
        enabled: !options.disabled
      })
    )
  )
)
automation.command("update").requiredOption("--id <automationId>").option("--name <name>").option("--trigger <trigger>").option("--conditions <json>", "Filter conditions JSON or @file").option("--actions <json>", "Automation actions JSON array or @file").option("--enabled <boolean>").description("Update automation rule").action(
  run(async (options: { id: string; name?: string; trigger?: string; conditions?: string; actions?: string; enabled?: string }) =>
    printJson(
      await client().request("PATCH", `/api/automations/${options.id}`, {
        name: options.name,
        trigger: options.trigger,
        conditions: options.conditions ? parseJson(options.conditions, {}) : undefined,
        actions: options.actions ? parseJson(options.actions, []) : undefined,
        enabled: options.enabled === undefined ? undefined : options.enabled === "true"
      })
    )
  )
)
automation.command("delete").requiredOption("--id <automationId>").description("Delete automation rule").action(
  run(async (options: { id: string }) => printJson(await client().request("DELETE", `/api/automations/${options.id}`)))
)
automation.command("runs").requiredOption("--id <automationId>").option("--page <page>", "Page number", "1").option("--page-size <pageSize>", "Page size", "30").description("List automation run history").action(
  run(async (options: { id: string; page: string; pageSize: string }) => {
    const params = new URLSearchParams({ page: options.page, pageSize: options.pageSize })
    printJson(await client().request("GET", `/api/automations/${options.id}/runs?${params.toString()}`))
  })
)

const formShare = program.command("form-share").description("Public form sharing commands")
formShare.command("get").requiredOption("--view-id <viewId>").description("Get form share settings for a form view").action(
  run(async (options: { viewId: string }) => printJson(await client().request("GET", `/api/views/${options.viewId}/form-share`)))
)
formShare.command("create").requiredOption("--view-id <viewId>").option("--enabled <boolean>", "Enable public link", "true").option("--title <title>").option("--description <text>").option("--submit-label <label>").description("Create or return public form share link").action(
  run(async (options: { viewId: string; enabled: string; title?: string; description?: string; submitLabel?: string }) =>
    printJson(
      await client().request("POST", `/api/views/${options.viewId}/form-share`, {
        enabled: options.enabled !== "false",
        title: options.title,
        description: options.description,
        submitLabel: options.submitLabel
      })
    )
  )
)
formShare.command("update").requiredOption("--view-id <viewId>").option("--enabled <boolean>").option("--title <title>").option("--description <text>").option("--submit-label <label>").description("Update public form share settings").action(
  run(async (options: { viewId: string; enabled?: string; title?: string; description?: string; submitLabel?: string }) =>
    printJson(
      await client().request("PATCH", `/api/views/${options.viewId}/form-share`, {
        enabled: options.enabled === undefined ? undefined : options.enabled === "true",
        title: options.title,
        description: options.description,
        submitLabel: options.submitLabel
      })
    )
  )
)
formShare.command("public-get").requiredOption("--token <token>").description("Read public form schema by token").action(
  run(async (options: { token: string }) => printJson(await client().request("GET", `/api/public/forms/${options.token}`)))
)
formShare.command("submit").requiredOption("--token <token>").requiredOption("--values <json>", "Values JSON or @file keyed by field id").description("Submit values to a public form").action(
  run(async (options: { token: string; values: string }) =>
    printJson(await client().request("POST", `/api/public/forms/${options.token}/submissions`, { values: parseJson(options.values, {}) }))
  )
)

const view = program.command("view").description("View commands")
view.command("create").requiredOption("--table-id <tableId>").requiredOption("--name <name>").option("--type <type>", "View type: grid|kanban|calendar|gantt|dashboard|form", "grid").option("--config <json>", "View config JSON or @file").option("--group-field-id <fieldId>", "Kanban/gantt/dashboard group field id").option("--date-field-id <fieldId>", "Calendar/dashboard date field id").option("--start-field-id <fieldId>", "Gantt start date field id").option("--end-field-id <fieldId>", "Gantt end date field id").option("--metric-field-id <fieldId>", "Dashboard metric field id").option("--title-field-id <fieldId>", "Kanban/calendar/gantt title field id").description("Create view").action(
  run(async (options: {
    tableId: string
    name: string
    type: string
    config?: string
    groupFieldId?: string
    dateFieldId?: string
    startFieldId?: string
    endFieldId?: string
    metricFieldId?: string
    titleFieldId?: string
  }) => {
    const config = parseJson<Record<string, unknown>>(options.config, {})
    if (options.groupFieldId || (options.type === "kanban" && options.titleFieldId)) {
      config.kanban = {
        ...(config.kanban && typeof config.kanban === "object" ? config.kanban : {}),
        groupFieldId: options.groupFieldId,
        titleFieldId: options.titleFieldId
      }
    }
    if (options.dateFieldId || (options.type === "calendar" && options.titleFieldId)) {
      config.calendar = {
        ...(config.calendar && typeof config.calendar === "object" ? config.calendar : {}),
        dateFieldId: options.dateFieldId,
        titleFieldId: options.titleFieldId
      }
    }
    if (options.startFieldId || options.endFieldId || (options.type === "gantt" && (options.titleFieldId || options.groupFieldId))) {
      config.gantt = {
        ...(config.gantt && typeof config.gantt === "object" ? config.gantt : {}),
        startFieldId: options.startFieldId,
        endFieldId: options.endFieldId,
        titleFieldId: options.titleFieldId,
        groupFieldId: options.groupFieldId
      }
    }
    if (options.metricFieldId || (options.type === "dashboard" && (options.groupFieldId || options.dateFieldId))) {
      config.dashboard = {
        ...(config.dashboard && typeof config.dashboard === "object" ? config.dashboard : {}),
        groupFieldId: options.groupFieldId,
        metricFieldId: options.metricFieldId,
        dateFieldId: options.dateFieldId
      }
    }
    printJson(
      await client().request("POST", `/api/tables/${options.tableId}/views`, {
        name: options.name,
        type: options.type,
        config
      })
    )
  })
)
view.command("update").requiredOption("--id <viewId>").option("--name <name>").option("--config <json>", "View config JSON or @file").option("--visibility <visibility>", "workspace|private").description("Update view name/config/visibility").action(
  run(async (options: { id: string; name?: string; config?: string; visibility?: string }) =>
    printJson(
      await client().request("PATCH", `/api/views/${options.id}`, {
        name: options.name,
        config: options.config ? parseJson(options.config, {}) : undefined,
        visibility: options.visibility
      })
    )
  )
)
view.command("duplicate").requiredOption("--id <viewId>").description("Duplicate view").action(
  run(async (options: { id: string }) => printJson(await client().request("POST", `/api/views/${options.id}/duplicate`, {})))
)
view.command("delete").requiredOption("--id <viewId>").description("Delete view").action(
  run(async (options: { id: string }) => printJson(await client().request("DELETE", `/api/views/${options.id}`)))
)
view.command("export").requiredOption("--id <viewId>").option("--out <path>", "Write CSV to file; otherwise stdout").description("Export view as CSV").action(
  run(async (options: { id: string; out?: string }) => {
    const { text } = await client().request("POST", `/api/views/${options.id}/exports`, {}, { raw: true })
    await writeTextOutput(options, text)
  })
)

const dataImport = program.command("import").description("Import commands")
dataImport.command("csv").requiredOption("--table-id <tableId>").option("--file <path>").option("--text <csv>").option("--create-missing-fields <boolean>", "Create missing fields", "true").description("Import CSV into a table").action(
  run(async (options: { tableId: string; file?: string; text?: string; createMissingFields: string }) =>
    printJson(
      await client().request("POST", `/api/tables/${options.tableId}/imports`, {
        csv: await readTextInput(options),
        createMissingFields: options.createMissingFields !== "false"
      })
    )
  )
)
dataImport.command("excel").requiredOption("--table-id <tableId>").requiredOption("--file <path>").option("--create-missing-fields <boolean>", "Create missing fields", "true").description("Import XLSX/XLS workbook into a table").action(
  run(async (options: { tableId: string; file: string; createMissingFields: string }) => {
    const target = path.resolve(options.file)
    const buffer = await fs.readFile(target)
    printJson(
      await client().request("POST", `/api/tables/${options.tableId}/imports`, {
        workbookBase64: buffer.toString("base64"),
        filename: path.basename(target),
        createMissingFields: options.createMissingFields !== "false"
      })
    )
  })
)

const file = program.command("file").description("File commands")
file.command("upload").requiredOption("--workspace-id <workspaceId>").requiredOption("--file <path>").option("--mime <mimeType>", "MIME type", "application/octet-stream").description("Upload file to local storage adapter").action(
  run(async (options: { workspaceId: string; file: string; mime: string }) => {
    const target = path.resolve(options.file)
    const buffer = await fs.readFile(target)
    const form = new FormData()
    form.set("workspaceId", options.workspaceId)
    form.set("file", new Blob([buffer as BlobPart], { type: options.mime }), path.basename(target))
    printJson(await client().request("POST", "/api/files/upload", form))
  })
)
file.command("download").requiredOption("--id <fileId>").requiredOption("--out <path>").description("Download a file through the permission-checked API").action(
  run(async (options: { id: string; out: string }) => {
    const result = await client().requestBinary("GET", `/api/files/${options.id}/download`)
    const target = path.resolve(options.out)
    await fs.mkdir(path.dirname(target), { recursive: true })
    await fs.writeFile(target, result.buffer)
    printJson({ ok: true, path: target, bytes: result.buffer.byteLength, contentType: result.response.headers.get("content-type") })
  })
)

const ai = program.command("ai").description("High-level commands useful for agents")
ai.command("bootstrap").requiredOption("--email <email>").requiredOption("--password <password>").option("--name <name>", "User name", "AI Operator").option("--workspace <name>", "Workspace name", "AI Workspace").option("--base <name>", "Base name", "AI Base").option("--table <name>", "Table name", "Tasks").description("Register or login, then create workspace/base/table and return IDs").action(
  run(async (options: { email: string; password: string; name: string; workspace: string; base: string; table: string }) => {
    const api = client()
    let user: CliUser
    try {
      user = (await api.request<{ user: CliUser }>("POST", "/api/auth/register", {
        email: options.email,
        password: options.password,
        name: options.name
      })).user
    } catch (error) {
      if (!(error instanceof CliError) || error.status !== 409) throw error
      user = (await api.request<{ user: CliUser }>("POST", "/api/auth/login", { email: options.email, password: options.password })).user
    }
    await api.saveAuth(api.lastCookie, user)
    const workspaceResult = await api.request<{ workspace: { id: string } }>("POST", "/api/workspaces", {
      name: options.workspace,
      icon: options.workspace.slice(0, 1).toUpperCase()
    })
    const baseResult = await api.request<{ base: { id: string } }>("POST", "/api/bases", {
      workspaceId: workspaceResult.workspace.id,
      name: options.base,
      icon: options.base.slice(0, 1).toUpperCase(),
      color: "moss"
    })
    const tableResult = await api.request<{
      table: { id: string; fields: Array<{ id: string; name: string; type: string }>; views: Array<{ id: string; name: string }> }
    }>("POST", "/api/tables", {
      baseId: baseResult.base.id,
      name: options.table,
      icon: options.table.slice(0, 1).toUpperCase()
    })
    printJson({
      user,
      workspaceId: workspaceResult.workspace.id,
      baseId: baseResult.base.id,
      tableId: tableResult.table.id,
      fields: tableResult.table.fields,
      views: tableResult.table.views
    })
  })
)

program.parseAsync(process.argv)
