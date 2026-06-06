import { assertHealthyPageHtml, assertStaticAssetResponse } from "./smoke-static-assets"

const baseUrl = process.env.APP_URL ?? "http://localhost:3000"
const requestTimeoutMs = Number(process.env.SMOKE_REQUEST_TIMEOUT_MS ?? 15000)

function absoluteUrl(pathOrUrl: string) {
  return pathOrUrl.startsWith("http://") || pathOrUrl.startsWith("https://") ? pathOrUrl : `${baseUrl}${pathOrUrl}`
}

async function request<T>(path: string, options: RequestInit = {}, cookie?: string): Promise<{ data: T; cookie?: string }> {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), requestTimeoutMs)
  const isFormDataBody = typeof FormData !== "undefined" && options.body instanceof FormData
  const response = await fetch(absoluteUrl(path), {
    ...options,
    signal: controller.signal,
    headers: {
      ...(options.body && !isFormDataBody ? { "content-type": "application/json" } : {}),
      ...(cookie ? { cookie } : {}),
      ...(options.headers ?? {})
    }
  }).finally(() => clearTimeout(timeout))
  const setCookie = response.headers.get("set-cookie")?.split(";")[0]
  const contentType = response.headers.get("content-type") ?? ""
  const data = contentType.includes("application/json") ? await response.json() : await response.text()
  if (!response.ok) {
    throw new Error(`${options.method ?? "GET"} ${path} failed: ${JSON.stringify(data)}`)
  }
  return { data: data as T, cookie: setCookie ?? cookie }
}

async function requestText(path: string, options: RequestInit = {}, cookie?: string): Promise<{ text: string; headers: Headers }> {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), requestTimeoutMs)
  const response = await fetch(absoluteUrl(path), {
    ...options,
    signal: controller.signal,
    headers: {
      ...(cookie ? { cookie } : {}),
      ...(options.headers ?? {})
    }
  }).finally(() => clearTimeout(timeout))
  const text = await response.text()
  if (!response.ok) {
    throw new Error(`${options.method ?? "GET"} ${path} failed: ${response.status} ${text.slice(0, 300)}`)
  }
  return { text, headers: response.headers }
}

async function assertPageStaticAssets(path: string, cookie?: string) {
  const page = await requestText(path, {}, cookie)
  const summary = assertHealthyPageHtml(path, page.text)

  for (const asset of summary.assets) {
    const response = await requestText(asset)
    assertStaticAssetResponse(path, asset, response.text, response.headers.get("content-type") ?? "")
  }

  return {
    page: path,
    assets: summary.assets.length,
    styles: summary.styles.length,
    scripts: summary.scripts.length
  }
}

async function expectRequestFailure(path: string, options: RequestInit, cookie: string | undefined, status: number, code: string) {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), requestTimeoutMs)
  const isFormDataBody = typeof FormData !== "undefined" && options.body instanceof FormData
  const response = await fetch(absoluteUrl(path), {
    ...options,
    signal: controller.signal,
    headers: {
      ...(options.body && !isFormDataBody ? { "content-type": "application/json" } : {}),
      ...(cookie ? { cookie } : {}),
      ...(options.headers ?? {})
    }
  }).finally(() => clearTimeout(timeout))
  const contentType = response.headers.get("content-type") ?? ""
  const data = contentType.includes("application/json") ? await response.json() : await response.text()
  const actualCode = typeof data === "object" && data && "error" in data ? (data as { error?: { code?: string } }).error?.code : undefined
  if (response.status !== status || actualCode !== code) {
    throw new Error(`${options.method ?? "GET"} ${path} expected ${status}/${code}, got ${response.status}: ${JSON.stringify(data)}`)
  }
}

function objectValue(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null
}

function hasAuditChange(payload: Record<string, unknown>, key: string, beforeValue: unknown, afterValue: unknown) {
  const before = objectValue(payload.before)
  const after = objectValue(payload.after)
  return JSON.stringify(before?.[key] ?? null) === JSON.stringify(beforeValue ?? null) && JSON.stringify(after?.[key] ?? null) === JSON.stringify(afterValue ?? null)
}

async function main() {
  await request("/api/health")
  await request("/api/ready")

  const suffix = Date.now()
  const ownerEmail = `smoke-${suffix}@example.com`
  const registered = await request<{ user: { id: string } }>("/api/auth/register", {
    method: "POST",
    body: JSON.stringify({
      email: ownerEmail,
      name: "Smoke Tester",
      password: "password123"
    })
  })
  const cookie = registered.cookie

  const workspace = await request<{ workspace: { id: string } }>(
    "/api/workspaces",
    {
      method: "POST",
      body: JSON.stringify({ name: "Smoke Workspace", icon: "S" })
    },
    cookie
  )

  const base = await request<{ base: { id: string } }>(
    "/api/bases",
    {
      method: "POST",
      body: JSON.stringify({ workspaceId: workspace.data.workspace.id, name: "Smoke Base", icon: "B", color: "moss" })
    },
    cookie
  )

  const table = await request<{
    table: {
      id: string
      fields: Array<{ id: string; name: string; type: string }>
      views: Array<{ id: string; type: string }>
    }
  }>(
    "/api/tables",
    {
      method: "POST",
      body: JSON.stringify({ baseId: base.data.base.id, name: "Smoke Table", icon: "T" })
    },
    cookie
  )

  const primary = table.data.table.fields[0]
  const statusField = table.data.table.fields.find((field) => field.name === "状态")
  const doneField = table.data.table.fields.find((field) => field.name === "完成")
  const formView = table.data.table.views.find((view) => view.type === "form")
  const viewTypes = new Set(table.data.table.views.map((view) => view.type))
  for (const type of ["grid", "kanban", "calendar", "gantt", "dashboard", "form"]) {
    if (!viewTypes.has(type)) throw new Error(`Missing default ${type} view`)
  }
  if (!formView) throw new Error("Missing form view")

  const lifecycleField = await request<{ field: { id: string; name: string; isRequired: boolean } }>(
    `/api/tables/${table.data.table.id}/fields`,
    {
      method: "POST",
      body: JSON.stringify({ name: "Smoke Field Draft", type: "text" })
    },
    cookie
  )
  const updatedLifecycleField = await request<{ field: { id: string; name: string; isRequired: boolean } }>(
    `/api/fields/${lifecycleField.data.field.id}`,
    {
      method: "PATCH",
      body: JSON.stringify({ name: "Smoke Field Final", isRequired: true })
    },
    cookie
  )
  if (updatedLifecycleField.data.field.name !== "Smoke Field Final" || !updatedLifecycleField.data.field.isRequired) {
    throw new Error("Field update lifecycle failed")
  }
  await request(`/api/fields/${lifecycleField.data.field.id}`, { method: "DELETE" }, cookie)
  const tableAfterFieldDelete = await request<{ table: { fields: Array<{ id: string; name: string }> } }>(
    `/api/tables/${table.data.table.id}`,
    {},
    cookie
  )
  if (tableAfterFieldDelete.data.table.fields.some((field) => field.id === lifecycleField.data.field.id)) {
    throw new Error("Field delete lifecycle failed")
  }

  const app = await request<{ app: { id: string; pages: Array<{ id: string; blocks: Array<{ id: string; type: string; title?: string | null; sortOrder: number; config: Record<string, unknown> }> }> } }>(
    `/api/workspaces/${workspace.data.workspace.id}/apps`,
    {
      method: "POST",
      body: JSON.stringify({
        baseId: base.data.base.id,
        name: "Smoke App",
        icon: "A",
        color: "moss",
        description: "Smoke business app"
      })
    },
    cookie
  )
  const appPageId = app.data.app.pages[0]?.id
  if (!appPageId) throw new Error("Created app missing home page")
  const appBlocks = app.data.app.pages.flatMap((page) => page.blocks.map((block) => block.type))
  if (!appBlocks.includes("dashboard")) throw new Error("Created app missing dashboard block")
  const defaultRecordListBlock = app.data.app.pages.flatMap((page) => page.blocks).find((block) => block.type === "recordList")
  if (!defaultRecordListBlock) throw new Error("Created app missing record list block")
  if (defaultRecordListBlock.config.tableId !== table.data.table.id || defaultRecordListBlock.config.limit !== 5) {
    throw new Error("Created app record list block was not normalized")
  }
  const workspaceApps = await request<{ apps: Array<{ id: string }> }>(`/api/workspaces/${workspace.data.workspace.id}/apps`, {}, cookie)
  if (!workspaceApps.data.apps.some((item) => item.id === app.data.app.id)) throw new Error("Workspace app list missing created app")
  const appDetail = await request<{ app: { id: string; name: string } }>(`/api/apps/${app.data.app.id}`, {}, cookie)
  if (appDetail.data.app.name !== "Smoke App") throw new Error("App detail did not load")
  await expectRequestFailure(
    `/api/apps/${app.data.app.id}/members`,
    { method: "POST", body: JSON.stringify({ email: ownerEmail, role: "viewer" }) },
    cookie,
    400,
    "BAD_REQUEST"
  )
  await expectRequestFailure(
    `/api/tables/${table.data.table.id}/members`,
    { method: "POST", body: JSON.stringify({ email: ownerEmail, role: "viewer" }) },
    cookie,
    400,
    "BAD_REQUEST"
  )
  const secondaryPage = await request<{ page: { id: string; name: string; icon?: string | null; sortOrder: number; blocks: Array<{ type: string; config: Record<string, unknown> }> } }>(
    `/api/apps/${app.data.app.id}/pages`,
    {
      method: "POST",
      body: JSON.stringify({ name: "Smoke Operations", icon: "运", template: "records" })
    },
    cookie
  )
  if (secondaryPage.data.page.name !== "Smoke Operations" || !secondaryPage.data.page.id) throw new Error("App page create smoke failed")
  const secondaryPageBlockTypes = secondaryPage.data.page.blocks.map((block) => block.type)
  if (!secondaryPageBlockTypes.includes("recordList") || !secondaryPageBlockTypes.includes("tableList") || !secondaryPageBlockTypes.includes("quickLinks")) {
    throw new Error("App page template smoke failed")
  }
  const updatedSecondaryPage = await request<{ page: { id: string; name: string; icon?: string | null; sortOrder: number } }>(
    `/api/app-pages/${secondaryPage.data.page.id}`,
    {
      method: "PATCH",
      body: JSON.stringify({ name: "Smoke Operations Updated", icon: "改", sortOrder: 500 })
    },
    cookie
  )
  if (updatedSecondaryPage.data.page.name !== "Smoke Operations Updated" || updatedSecondaryPage.data.page.icon !== "改" || updatedSecondaryPage.data.page.sortOrder !== 500) {
    throw new Error("App page update smoke failed")
  }
  const pageTextBlock = await request<{ block: { id: string; type: string; config: { body?: string } } }>(
    `/api/app-pages/${secondaryPage.data.page.id}/blocks`,
    {
      method: "POST",
      body: JSON.stringify({ type: "text", title: "Page Note", config: { body: "Secondary page note" } })
    },
    cookie
  )
  if (pageTextBlock.data.block.type !== "text" || pageTextBlock.data.block.config.body !== "Secondary page note") throw new Error("App page block smoke failed")
  const appAfterPageCreate = await request<{ app: { pages: Array<{ id: string; blocks: Array<{ id: string }> }> } }>(`/api/apps/${app.data.app.id}`, {}, cookie)
  if (!appAfterPageCreate.data.app.pages.some((page) => page.id === secondaryPage.data.page.id && page.blocks.some((block) => block.id === pageTextBlock.data.block.id))) {
    throw new Error("App page detail smoke failed")
  }
  const duplicatedPage = await request<{ page: { id: string; name: string; blocks: Array<{ type: string; config: Record<string, unknown> }> } }>(
    `/api/app-pages/${secondaryPage.data.page.id}/duplicate`,
    {
      method: "POST",
      body: JSON.stringify({ name: "Smoke Operations Copy", icon: "复" })
    },
    cookie
  )
  const duplicatedPageBlockTypes = duplicatedPage.data.page.blocks.map((block) => block.type)
  if (
    duplicatedPage.data.page.name !== "Smoke Operations Copy" ||
    !duplicatedPageBlockTypes.includes("recordList") ||
    !duplicatedPageBlockTypes.includes("text") ||
    duplicatedPage.data.page.blocks.length !== secondaryPage.data.page.blocks.length + 1
  ) {
    throw new Error("App page duplicate smoke failed")
  }
  await request(`/api/app-pages/${duplicatedPage.data.page.id}`, { method: "DELETE" }, cookie)
  await request(`/api/app-pages/${secondaryPage.data.page.id}`, { method: "DELETE" }, cookie)
  const appAfterPageDelete = await request<{ app: { pages: Array<{ id: string }> } }>(`/api/apps/${app.data.app.id}`, {}, cookie)
  if (appAfterPageDelete.data.app.pages.some((page) => page.id === secondaryPage.data.page.id)) throw new Error("App page delete smoke failed")
  await expectRequestFailure(`/api/app-pages/${appPageId}`, { method: "DELETE" }, cookie, 400, "BAD_REQUEST")
  const appDashboard = await request<{ totals: { tableCount: number; recordCount: number }; tables: Array<{ tableId: string; recordCount: number }> }>(
    `/api/apps/${app.data.app.id}/dashboard?limit=4`,
    {},
    cookie
  )
  if (appDashboard.data.totals.tableCount < 1 || !appDashboard.data.tables.some((item) => item.tableId === table.data.table.id)) {
    throw new Error("App dashboard smoke failed")
  }
  const gridView = table.data.table.views.find((view) => view.type === "grid") ?? table.data.table.views[0]
  const staticAssetChecks = await Promise.all([
    assertPageStaticAssets("/workspaces", cookie),
    assertPageStaticAssets(`/apps/${app.data.app.id}`, cookie),
    assertPageStaticAssets(`/workspaces/${workspace.data.workspace.id}/permissions`, cookie),
    assertPageStaticAssets(`/tables/${table.data.table.id}/views/${gridView.id}`, cookie)
  ])
  const recordListBlock = await request<{ block: { id: string; type: string; config: { tableId?: string; viewId?: string; limit?: number; width?: string } } }>(
    `/api/app-pages/${appPageId}/blocks`,
    {
      method: "POST",
      body: JSON.stringify({ type: "recordList", title: "Smoke Records", config: { tableId: table.data.table.id, viewId: gridView?.id, limit: 7, width: "half" } })
    },
    cookie
  )
  if (recordListBlock.data.block.type !== "recordList" || recordListBlock.data.block.config.tableId !== table.data.table.id || recordListBlock.data.block.config.limit !== 7 || recordListBlock.data.block.config.width !== "half") {
    throw new Error("App record list block create smoke failed")
  }
  const updatedRecordListBlock = await request<{ block: { id: string; config: { tableId?: string; limit?: number; width?: string } } }>(
    `/api/app-blocks/${recordListBlock.data.block.id}`,
    {
      method: "PATCH",
      body: JSON.stringify({ config: { tableId: table.data.table.id, viewId: gridView?.id, limit: 3 } })
    },
    cookie
  )
  if (updatedRecordListBlock.data.block.config.tableId !== table.data.table.id || updatedRecordListBlock.data.block.config.limit !== 3 || updatedRecordListBlock.data.block.config.width !== "half") {
    throw new Error("App record list block update smoke failed")
  }
  const textBlock = await request<{ block: { id: string; type: string; title?: string | null; config: { body?: string; width?: string } } }>(
    `/api/app-pages/${appPageId}/blocks`,
    {
      method: "POST",
      body: JSON.stringify({ type: "text", title: "Smoke Note", config: { body: "Initial app note", width: "third" } })
    },
    cookie
  )
  if (textBlock.data.block.type !== "text" || textBlock.data.block.config.body !== "Initial app note" || textBlock.data.block.config.width !== "third") {
    throw new Error("App block create smoke failed")
  }
  const updatedTextBlock = await request<{ block: { id: string; title?: string | null; config: { body?: string; width?: string } } }>(
    `/api/app-blocks/${textBlock.data.block.id}`,
    {
      method: "PATCH",
      body: JSON.stringify({ title: "Smoke Note Updated", config: { body: "Updated app note" }, sortOrder: 900 })
    },
    cookie
  )
  if (updatedTextBlock.data.block.title !== "Smoke Note Updated" || updatedTextBlock.data.block.config.body !== "Updated app note" || updatedTextBlock.data.block.config.width !== "third") {
    throw new Error("App block update smoke failed")
  }
  await request(`/api/app-blocks/${textBlock.data.block.id}`, { method: "DELETE" }, cookie)
  const appAfterBlockDelete = await request<{ app: { pages: Array<{ blocks: Array<{ id: string }> }> } }>(`/api/apps/${app.data.app.id}`, {}, cookie)
  if (appAfterBlockDelete.data.app.pages.some((page) => page.blocks.some((block) => block.id === textBlock.data.block.id))) {
    throw new Error("App block delete smoke failed")
  }

  const automation = await request<{ rule: { id: string } }>(
    `/api/tables/${table.data.table.id}/automations`,
    {
      method: "POST",
      body: JSON.stringify({
        name: "Smoke automation",
        trigger: "record.created",
        conditions: { operator: "and", conditions: [{ fieldId: primary.id, operator: "equals", value: "Smoke Record" }] },
        actions: [
          { type: "addComment", body: "Auto comment for {{名称}}" },
          { type: "notify", title: "Smoke notify {{名称}}", body: "Automation notification for {{tableName}}" },
          ...(doneField ? [{ type: "updateRecord", values: { [doneField.id]: true } }] : [])
        ]
      })
    },
    cookie
  )

  const createdRecord = await request<{ record: { id: string } }>(
    `/api/tables/${table.data.table.id}/records`,
    {
      method: "POST",
      body: JSON.stringify({ values: { [primary.id]: "Smoke Record" } })
    },
    cookie
  )
  const linkField = await request<{ field: { id: string; type: string; config: { linkedTableId?: string } } }>(
    `/api/tables/${table.data.table.id}/fields`,
    {
      method: "POST",
      body: JSON.stringify({
        name: "关联记录",
        type: "linkRecord",
        config: { linkedTableId: table.data.table.id }
      })
    },
    cookie
  )
  if (linkField.data.field.type !== "linkRecord" || linkField.data.field.config.linkedTableId !== table.data.table.id) {
    throw new Error("Link record field smoke failed")
  }
  const lookupField = await request<{ field: { id: string; type: string; config: { relationFieldId?: string; lookupFieldId?: string } } }>(
    `/api/tables/${table.data.table.id}/fields`,
    {
      method: "POST",
      body: JSON.stringify({
        name: "关联名称",
        type: "lookup",
        config: {
          relationFieldId: linkField.data.field.id,
          lookupFieldId: primary.id
        }
      })
    },
    cookie
  )
  if (
    lookupField.data.field.type !== "lookup" ||
    lookupField.data.field.config.relationFieldId !== linkField.data.field.id ||
    lookupField.data.field.config.lookupFieldId !== primary.id
  ) {
    throw new Error("Lookup field smoke failed")
  }
  const rollupField = await request<{ field: { id: string; type: string; config: { relationFieldId?: string; rollupFunction?: string } } }>(
    `/api/tables/${table.data.table.id}/fields`,
    {
      method: "POST",
      body: JSON.stringify({
        name: "关联数量",
        type: "rollup",
        config: {
          relationFieldId: linkField.data.field.id,
          rollupFunction: "count"
        }
      })
    },
    cookie
  )
  if (
    rollupField.data.field.type !== "rollup" ||
    rollupField.data.field.config.relationFieldId !== linkField.data.field.id ||
    rollupField.data.field.config.rollupFunction !== "count"
  ) {
    throw new Error("Rollup field smoke failed")
  }
  const quantityField = await request<{ field: { id: string; type: string } }>(
    `/api/tables/${table.data.table.id}/fields`,
    {
      method: "POST",
      body: JSON.stringify({ name: "数量", type: "number" })
    },
    cookie
  )
  const priceField = await request<{ field: { id: string; type: string } }>(
    `/api/tables/${table.data.table.id}/fields`,
    {
      method: "POST",
      body: JSON.stringify({ name: "单价", type: "number" })
    },
    cookie
  )
  const secretField = await request<{ field: { id: string; type: string; visibility: string } }>(
    `/api/tables/${table.data.table.id}/fields`,
    {
      method: "POST",
      body: JSON.stringify({ name: "内部成本", type: "number", visibility: "private" })
    },
    cookie
  )
  if (secretField.data.field.visibility !== "private") throw new Error("Private field create smoke failed")
  const formulaField = await request<{ field: { id: string; type: string; config: { formulaExpression?: string } } }>(
    `/api/tables/${table.data.table.id}/fields`,
    {
      method: "POST",
      body: JSON.stringify({
        name: "公式总价",
        type: "formula",
        config: {
          formulaExpression: "ROUND({数量} * {单价} / 5, 2)"
        }
      })
    },
    cookie
  )
  if (formulaField.data.field.type !== "formula" || formulaField.data.field.config.formulaExpression !== "ROUND({数量} * {单价} / 5, 2)") {
    throw new Error("Formula field smoke failed")
  }
  const approvalField = await request<{ field: { id: string; type: string; config: { options?: Array<{ id: string }> } } }>(
    `/api/tables/${table.data.table.id}/fields`,
    {
      method: "POST",
      body: JSON.stringify({
        name: "审批状态",
        type: "singleSelect",
        config: {
          options: [
            { id: "draft", label: "草稿", color: "gray" },
            { id: "review", label: "审批中", color: "sky" },
            { id: "approved", label: "已通过", color: "moss" },
            { id: "rejected", label: "已驳回", color: "berry" }
          ]
        }
      })
    },
    cookie
  )
  if (approvalField.data.field.type !== "singleSelect" || !approvalField.data.field.config.options?.some((option) => option.id === "review")) {
    throw new Error("Approval field smoke failed")
  }
  const approvalApp = await request<{ app: { id: string; pages: Array<{ blocks: Array<{ type: string }> }> } }>(
    `/api/workspaces/${workspace.data.workspace.id}/apps`,
    {
      method: "POST",
      body: JSON.stringify({
        baseId: base.data.base.id,
        name: "Approval App",
        icon: "A",
        color: "berry",
        description: "Approval inbox smoke app"
      })
    },
    cookie
  )
  const approvalAppBlocks = approvalApp.data.app.pages.flatMap((page) => page.blocks.map((block) => block.type))
  if (!approvalAppBlocks.includes("workflowInbox")) throw new Error("Approval app missing workflow inbox block")
  if (!approvalAppBlocks.includes("dashboard")) throw new Error("Approval app missing dashboard block")
  if (!approvalAppBlocks.includes("recordList")) throw new Error("Approval app missing record list block")
  const linkedRecord = await request<{ record: { id: string; version: number } }>(
    `/api/records/${createdRecord.data.record.id}`,
    {
      method: "PATCH",
      body: JSON.stringify({
        values: {
          [linkField.data.field.id]: [createdRecord.data.record.id],
          [quantityField.data.field.id]: 3,
          [priceField.data.field.id]: 12,
          [secretField.data.field.id]: 999
        }
      })
    },
    cookie
  )
  await expectRequestFailure(
    `/api/records/${createdRecord.data.record.id}`,
    { method: "PATCH", body: JSON.stringify({ values: { [formulaField.data.field.id]: 99 } }) },
    cookie,
    400,
    "BAD_REQUEST"
  )
  await expectRequestFailure(
    `/api/fields/${quantityField.data.field.id}`,
    { method: "DELETE" },
    cookie,
    400,
    "BAD_REQUEST"
  )
  const submittedApproval = await request<{ record: { values: Record<string, unknown>; version: number } }>(
    `/api/records/${createdRecord.data.record.id}/approval`,
    {
      method: "POST",
      body: JSON.stringify({ action: "submit", version: linkedRecord.data.record.version })
    },
    cookie
  )
  if (submittedApproval.data.record.values[approvalField.data.field.id] !== "review") {
    throw new Error("Approval submit smoke failed")
  }
  const approvalInbox = await request<{ items: Array<{ recordId: string; title: string }>; total: number }>(
    `/api/apps/${approvalApp.data.app.id}/workflow-inbox?limit=8`,
    {},
    cookie
  )
  if (!approvalInbox.data.items.some((item) => item.recordId === createdRecord.data.record.id && item.title === "Smoke Record")) {
    throw new Error("Approval inbox smoke failed")
  }
  const approvedApproval = await request<{ record: { values: Record<string, unknown>; version: number } }>(
    `/api/records/${createdRecord.data.record.id}/approval`,
    {
      method: "POST",
      body: JSON.stringify({ action: "approve", version: submittedApproval.data.record.version })
    },
    cookie
  )
  if (approvedApproval.data.record.values[approvalField.data.field.id] !== "approved") {
    throw new Error("Approval approve smoke failed")
  }

  const viewerRegistered = await request<{ user: { id: string } }>("/api/auth/register", {
    method: "POST",
    body: JSON.stringify({
      email: `smoke-viewer-${suffix}@example.com`,
      name: "Smoke Viewer",
      password: "password123"
    })
  })
  const editorRegistered = await request<{ user: { id: string } }>("/api/auth/register", {
    method: "POST",
    body: JSON.stringify({
      email: `smoke-editor-${suffix}@example.com`,
      name: "Smoke Editor",
      password: "password123"
    })
  })
  const recoverRegistered = await request<{ user: { id: string } }>("/api/auth/register", {
    method: "POST",
    body: JSON.stringify({
      email: `smoke-recover-${suffix}@example.com`,
      name: "Smoke Recover",
      password: "password123"
    })
  })
  const templateRegistered = await request<{ user: { id: string } }>("/api/auth/register", {
    method: "POST",
    body: JSON.stringify({
      email: `smoke-template-${suffix}@example.com`,
      name: "Smoke Template",
      password: "password123"
    })
  })
  const invitedEmail = `smoke-invited-${suffix}@example.com`
  const invitedWorkspaceMember = await request<{
    invitation: { id: string; email: string; role: string; status: string }
  }>(
    `/api/workspaces/${workspace.data.workspace.id}/members`,
    {
      method: "POST",
      body: JSON.stringify({ email: invitedEmail, role: "admin" })
    },
    cookie
  )
  if (invitedWorkspaceMember.data.invitation.email !== invitedEmail || invitedWorkspaceMember.data.invitation.role !== "admin" || invitedWorkspaceMember.data.invitation.status !== "pending") {
    throw new Error("Workspace invitation was not created for an unregistered email")
  }
  const cancelledEmail = `smoke-cancelled-${suffix}@example.com`
  const cancelledWorkspaceMember = await request<{
    invitation: { id: string; email: string; role: string; status: string }
  }>(
    `/api/workspaces/${workspace.data.workspace.id}/members`,
    {
      method: "POST",
      body: JSON.stringify({ email: cancelledEmail, role: "viewer" })
    },
    cookie
  )
  await request(
    `/api/workspaces/${workspace.data.workspace.id}/members`,
    {
      method: "DELETE",
      body: JSON.stringify({ invitationId: cancelledWorkspaceMember.data.invitation.id })
    },
    cookie
  )
  const workspaceWithInvitations = await request<{
    workspace: {
      invitations?: Array<{ id: string; email: string; role: string; status: string }>
    }
  }>(`/api/workspaces/${workspace.data.workspace.id}`, {}, cookie)
  if (!workspaceWithInvitations.data.workspace.invitations?.some((invitation) => invitation.email === invitedEmail && invitation.role === "admin")) {
    throw new Error("Workspace did not expose pending invitation to managers")
  }
  if (workspaceWithInvitations.data.workspace.invitations?.some((invitation) => invitation.email === cancelledEmail)) {
    throw new Error("Cancelled workspace invitation was still listed as pending")
  }
  const invitedRegistered = await request<{ user: { id: string } }>("/api/auth/register", {
    method: "POST",
    body: JSON.stringify({
      email: invitedEmail,
      name: "Smoke Invited",
      password: "password123"
    })
  })
  const workspaceAfterInvitationAccept = await request<{
    workspace: {
      members: Array<{ userId: string; role: string; user: { email: string } }>
      invitations?: Array<{ email: string }>
    }
  }>(`/api/workspaces/${workspace.data.workspace.id}`, {}, cookie)
  if (!workspaceAfterInvitationAccept.data.workspace.members.some((member) => member.userId === invitedRegistered.data.user.id && member.role === "admin")) {
    throw new Error("Accepted workspace invitation did not create the expected workspace membership")
  }
  if (workspaceAfterInvitationAccept.data.workspace.invitations?.some((invitation) => invitation.email === invitedEmail)) {
    throw new Error("Accepted workspace invitation remained pending")
  }
  await request(`/api/workspaces/${workspace.data.workspace.id}`, {}, invitedRegistered.cookie)
  const invitationAudit = await request<{ items: Array<{ action: string; resourceType: string; payload: Record<string, unknown> }> }>(
    `/api/workspaces/${workspace.data.workspace.id}/permissions/audit?resourceType=workspaceInvitation&q=${encodeURIComponent(invitedEmail)}`,
    {},
    cookie
  )
  if (
    !invitationAudit.data.items.some((activity) => activity.action === "member.invited" && activity.resourceType === "workspaceInvitation" && activity.payload.email === invitedEmail) ||
    !invitationAudit.data.items.some((activity) => activity.action === "member.invitation.accepted" && activity.resourceType === "workspaceInvitation" && activity.payload.email === invitedEmail)
  ) {
    throw new Error("Workspace invitation audit did not record invitation and acceptance")
  }
  const ownershipTransfer = await request<{
    ok: boolean
    owner: { userId: string; role: string; user: { email: string } }
    previousOwner: { userId: string; role: string; user: { email: string } }
  }>(
    `/api/workspaces/${workspace.data.workspace.id}/members`,
    { method: "PATCH", body: JSON.stringify({ userId: invitedRegistered.data.user.id }) },
    cookie
  )
  if (
    !ownershipTransfer.data.ok ||
    ownershipTransfer.data.owner.userId !== invitedRegistered.data.user.id ||
    ownershipTransfer.data.owner.role !== "owner" ||
    ownershipTransfer.data.previousOwner.userId !== registered.data.user.id ||
    ownershipTransfer.data.previousOwner.role !== "admin"
  ) {
    throw new Error("Workspace owner transfer did not update owner and previous owner roles")
  }
  const workspaceAfterOwnerTransfer = await request<{ workspace: { ownerId: string; members: Array<{ userId: string; role: string }> } }>(`/api/workspaces/${workspace.data.workspace.id}`, {}, cookie)
  if (
    workspaceAfterOwnerTransfer.data.workspace.ownerId !== invitedRegistered.data.user.id ||
    !workspaceAfterOwnerTransfer.data.workspace.members.some((member) => member.userId === invitedRegistered.data.user.id && member.role === "owner") ||
    !workspaceAfterOwnerTransfer.data.workspace.members.some((member) => member.userId === registered.data.user.id && member.role === "admin")
  ) {
    throw new Error("Workspace owner transfer did not persist ownerId and member role changes")
  }
  await expectRequestFailure(
    `/api/workspaces/${workspace.data.workspace.id}/members`,
    { method: "PATCH", body: JSON.stringify({ userId: registered.data.user.id }) },
    cookie,
    403,
    "FORBIDDEN"
  )
  const ownershipTransferBack = await request<{ ok: boolean; owner: { userId: string; role: string } }>(
    `/api/workspaces/${workspace.data.workspace.id}/members`,
    { method: "PATCH", body: JSON.stringify({ userId: registered.data.user.id }) },
    invitedRegistered.cookie
  )
  if (!ownershipTransferBack.data.ok || ownershipTransferBack.data.owner.userId !== registered.data.user.id || ownershipTransferBack.data.owner.role !== "owner") {
    throw new Error("New workspace owner could not transfer ownership back")
  }
  const ownershipAudit = await request<{ items: Array<{ action: string; resourceType: string; payload: Record<string, unknown> }> }>(
    `/api/workspaces/${workspace.data.workspace.id}/permissions/audit?action=member.owner.transferred&q=${encodeURIComponent(invitedEmail)}`,
    {},
    cookie
  )
  if (!ownershipAudit.data.items.some((activity) => activity.action === "member.owner.transferred" && activity.resourceType === "workspaceMember" && activity.payload.newOwnerUserId === invitedRegistered.data.user.id)) {
    throw new Error("Workspace owner transfer audit was not recorded")
  }
  const cancelledInvitationAudit = await request<{ items: Array<{ action: string; resourceType: string; payload: Record<string, unknown> }> }>(
    `/api/workspaces/${workspace.data.workspace.id}/permissions/audit?resourceType=workspaceInvitation&q=${encodeURIComponent(cancelledEmail)}`,
    {},
    cookie
  )
  if (!cancelledInvitationAudit.data.items.some((activity) => activity.action === "member.invitation.cancelled" && activity.resourceType === "workspaceInvitation" && activity.payload.email === cancelledEmail)) {
    throw new Error("Workspace invitation cancellation audit was not recorded")
  }
  await request(
    `/api/workspaces/${workspace.data.workspace.id}/members`,
    {
      method: "POST",
      body: JSON.stringify({ email: `smoke-viewer-${suffix}@example.com`, role: "viewer" })
    },
    cookie
  )
  await request(
    `/api/workspaces/${workspace.data.workspace.id}/members`,
    {
      method: "POST",
      body: JSON.stringify({ email: `smoke-editor-${suffix}@example.com`, role: "editor" })
    },
    cookie
  )
  await request(
    `/api/workspaces/${workspace.data.workspace.id}/members`,
    {
      method: "POST",
      body: JSON.stringify({ email: `smoke-template-${suffix}@example.com`, role: "viewer" })
    },
    cookie
  )
  await expectRequestFailure(
    `/api/workspaces/${workspace.data.workspace.id}/members`,
    { method: "POST", body: JSON.stringify({ email: ownerEmail, role: "viewer" }) },
    cookie,
    400,
    "BAD_REQUEST"
  )
  const secondAppManager = await request<{ member: { role: string; user: { email: string } } }>(
    `/api/apps/${app.data.app.id}/members`,
    {
      method: "POST",
      body: JSON.stringify({ email: `smoke-editor-${suffix}@example.com`, role: "manager" })
    },
    cookie
  )
  if (secondAppManager.data.member.role !== "manager") throw new Error("Second app manager setup failed")
  const demotedAppManager = await request<{ member: { role: string; user: { email: string } } }>(
    `/api/apps/${app.data.app.id}/members`,
    {
      method: "POST",
      body: JSON.stringify({ email: ownerEmail, role: "viewer" })
    },
    cookie
  )
  if (demotedAppManager.data.member.role !== "viewer") throw new Error("App manager demotion with backup manager failed")
  const appMemberRollbackAudit = await request<{ items: Array<{ id: string; action: string; payload: Record<string, unknown> }> }>(
    `/api/workspaces/${workspace.data.workspace.id}/permissions/audit?action=app.member.upserted&q=${encodeURIComponent(ownerEmail)}`,
    {},
    cookie
  )
  const appMemberRollbackActivity = appMemberRollbackAudit.data.items.find((activity) => activity.payload.appId === app.data.app.id && activity.payload.role === "viewer")
  if (!appMemberRollbackActivity) throw new Error("App member rollback audit activity was not found")
  await request(`/api/workspaces/${workspace.data.workspace.id}/permissions/audit/${appMemberRollbackActivity.id}/rollback`, { method: "POST" }, cookie)
  const appAfterMemberRollback = await request<{ app: { members: Array<{ role: string; user: { email: string } }> } }>(`/api/apps/${app.data.app.id}`, {}, cookie)
  if (!appAfterMemberRollback.data.app.members.some((member) => member.user.email === ownerEmail && member.role === "manager")) {
    throw new Error("App member audit rollback did not restore manager role")
  }
  const secondTableManager = await request<{ member: { role: string; user: { email: string } } }>(
    `/api/tables/${table.data.table.id}/members`,
    {
      method: "POST",
      body: JSON.stringify({ email: `smoke-editor-${suffix}@example.com`, role: "manager" })
    },
    cookie
  )
  if (secondTableManager.data.member.role !== "manager") throw new Error("Second table manager setup failed")
  const demotedTableManager = await request<{ member: { role: string; user: { email: string } } }>(
    `/api/tables/${table.data.table.id}/members`,
    {
      method: "POST",
      body: JSON.stringify({ email: ownerEmail, role: "viewer" })
    },
    cookie
  )
  if (demotedTableManager.data.member.role !== "viewer") throw new Error("Table manager demotion with backup manager failed")
  const tableMemberRollbackAudit = await request<{ items: Array<{ id: string; action: string; payload: Record<string, unknown> }> }>(
    `/api/workspaces/${workspace.data.workspace.id}/permissions/audit?action=table.member.upserted&tableId=${table.data.table.id}&q=${encodeURIComponent(ownerEmail)}`,
    {},
    cookie
  )
  const tableMemberRollbackActivity = tableMemberRollbackAudit.data.items.find((activity) => activity.payload.tableId === table.data.table.id && activity.payload.role === "viewer")
  if (!tableMemberRollbackActivity) throw new Error("Table member rollback audit activity was not found")
  await request(`/api/workspaces/${workspace.data.workspace.id}/permissions/audit/${tableMemberRollbackActivity.id}/rollback`, { method: "POST" }, cookie)
  const tableAfterMemberRollback = await request<{ table: { members: Array<{ role: string; user: { email: string } }> } }>(`/api/tables/${table.data.table.id}`, {}, cookie)
  if (!tableAfterMemberRollback.data.table.members.some((member) => member.user.email === ownerEmail && member.role === "manager")) {
    throw new Error("Table member audit rollback did not restore manager role")
  }
  const viewerTableEditor = await request<{ member: { role: string; user: { email: string } } }>(
    `/api/tables/${table.data.table.id}/members`,
    {
      method: "POST",
      body: JSON.stringify({ email: `smoke-viewer-${suffix}@example.com`, role: "editor" })
    },
    cookie
  )
  if (viewerTableEditor.data.member.role !== "editor") throw new Error("Workspace viewer table editor setup failed")
  const viewerGrantOverview = await request<{
    members: Array<{ userId: string; accessSummary?: { appGrants: number; tableGrants: number; privateAppGrants: number; privateTableGrants: number; appManagerGrants: number; tableManagerGrants: number } }>
  }>(`/api/workspaces/${workspace.data.workspace.id}/permissions?userId=${viewerRegistered.data.user.id}`, {}, cookie)
  const viewerGrantSummary = viewerGrantOverview.data.members.find((member) => member.userId === viewerRegistered.data.user.id)?.accessSummary
  if (!viewerGrantSummary || viewerGrantSummary.tableGrants < 1) {
    throw new Error("Permission overview did not expose member explicit table grant summary")
  }
  const viewerEditedRecord = await request<{ record: { values: Record<string, unknown> } }>(
    `/api/records/${createdRecord.data.record.id}`,
    { method: "PATCH", body: JSON.stringify({ values: { [primary.id]: "Smoke Record Viewer Edit" } }) },
    viewerRegistered.cookie
  )
  if (viewerEditedRecord.data.record.values[primary.id] !== "Smoke Record Viewer Edit") {
    throw new Error("Explicit table editor role did not grant update on workspace-visible table")
  }
  await request(
    `/api/records/${createdRecord.data.record.id}`,
    { method: "PATCH", body: JSON.stringify({ values: { [primary.id]: "Smoke Record" } }) },
    viewerRegistered.cookie
  )
  const tableMemberAdditionRollbackAudit = await request<{ items: Array<{ id: string; action: string; payload: Record<string, unknown> }> }>(
    `/api/workspaces/${workspace.data.workspace.id}/permissions/audit?action=table.member.upserted&tableId=${table.data.table.id}&q=${encodeURIComponent(`smoke-viewer-${suffix}@example.com`)}`,
    {},
    cookie
  )
  const tableMemberAdditionRollbackActivity = tableMemberAdditionRollbackAudit.data.items.find((activity) => activity.payload.tableId === table.data.table.id && activity.payload.role === "editor")
  if (!tableMemberAdditionRollbackActivity) throw new Error("Table member addition rollback audit activity was not found")
  await request(`/api/workspaces/${workspace.data.workspace.id}/permissions/audit/${tableMemberAdditionRollbackActivity.id}/rollback`, { method: "POST" }, cookie)
  const tableAfterMemberAdditionRollback = await request<{ table: { members: Array<{ user: { email: string } }> } }>(`/api/tables/${table.data.table.id}`, {}, cookie)
  if (tableAfterMemberAdditionRollback.data.table.members.some((member) => member.user.email === `smoke-viewer-${suffix}@example.com`)) {
    throw new Error("Table member addition audit rollback did not remove temporary table editor grant")
  }
  const tableEditorTemplatePreview = await request<{
    plan: {
      template: { id: string }
      member: { beforeWorkspaceRole: string; afterWorkspaceRole: string }
      changes: { tableRoles: Array<{ id: string; beforeRole: string | null; afterRole: string | null }> }
      summary: { tableRolesChanged: number }
    }
  }>(
    `/api/workspaces/${workspace.data.workspace.id}/permissions/templates`,
    {
      method: "POST",
      body: JSON.stringify({ userId: templateRegistered.data.user.id, templateId: "tableEditor", tableId: table.data.table.id, dryRun: true })
    },
    cookie
  )
  if (
    tableEditorTemplatePreview.data.plan.template.id !== "tableEditor" ||
    tableEditorTemplatePreview.data.plan.member.beforeWorkspaceRole !== "viewer" ||
    tableEditorTemplatePreview.data.plan.member.afterWorkspaceRole !== "viewer" ||
    tableEditorTemplatePreview.data.plan.summary.tableRolesChanged !== 1 ||
    !tableEditorTemplatePreview.data.plan.changes.tableRoles.some((change) => change.id === table.data.table.id && change.beforeRole === null && change.afterRole === "editor")
  ) {
    throw new Error("Permission template preview did not produce table editor grant")
  }
  await request(
    `/api/workspaces/${workspace.data.workspace.id}/permissions/templates`,
    {
      method: "POST",
      body: JSON.stringify({ userId: templateRegistered.data.user.id, templateId: "tableEditor", tableId: table.data.table.id, dryRun: false })
    },
    cookie
  )
  const templateEditedRecord = await request<{ record: { values: Record<string, unknown> } }>(
    `/api/records/${createdRecord.data.record.id}`,
    { method: "PATCH", body: JSON.stringify({ values: { [primary.id]: "Smoke Record Template Edit" } }) },
    templateRegistered.cookie
  )
  if (templateEditedRecord.data.record.values[primary.id] !== "Smoke Record Template Edit") {
    throw new Error("Permission template table editor grant did not allow record edit")
  }
  await request(
    `/api/workspaces/${workspace.data.workspace.id}/permissions/templates`,
    {
      method: "POST",
      body: JSON.stringify({ userId: templateRegistered.data.user.id, templateId: "workspaceViewer", dryRun: false })
    },
    cookie
  )
  await expectRequestFailure(
    `/api/records/${createdRecord.data.record.id}`,
    { method: "PATCH", body: JSON.stringify({ values: { [primary.id]: "Smoke Record Template Denied" } }) },
    templateRegistered.cookie,
    403,
    "FORBIDDEN"
  )
  const templatePermissionOverview = await request<{
    audit: Array<{ action: string; payload: Record<string, unknown> }>
    preview: { workspaceRole: string; tables: Array<{ id: string; tableRole: string | null; actions: string[] }> }
  }>(`/api/workspaces/${workspace.data.workspace.id}/permissions?userId=${templateRegistered.data.user.id}`, {}, cookie)
  const templatePermissionTable = templatePermissionOverview.data.preview.tables.find((item) => item.id === table.data.table.id)
  if (!templatePermissionTable || templatePermissionTable.tableRole !== null || templatePermissionTable.actions.includes("update")) {
    throw new Error("Permission template workspace viewer reset did not clear table editor grant")
  }
  if (!templatePermissionOverview.data.audit.some((activity) => activity.action === "table.member.removed" && activity.payload.templateId === "workspaceViewer")) {
    throw new Error("Permission template audit did not record table member cleanup")
  }
  await request(
    `/api/records/${createdRecord.data.record.id}`,
    { method: "PATCH", body: JSON.stringify({ values: { [primary.id]: "Smoke Record" } }) },
    cookie
  )
  await request(
    `/api/workspaces/${workspace.data.workspace.id}/members`,
    {
      method: "POST",
      body: JSON.stringify({ email: `smoke-recover-${suffix}@example.com`, role: "viewer" })
    },
    cookie
  )
  await request(
    `/api/apps/${app.data.app.id}/members`,
    {
      method: "POST",
      body: JSON.stringify({ email: `smoke-recover-${suffix}@example.com`, role: "viewer" })
    },
    cookie
  )
  await request(
    `/api/tables/${table.data.table.id}/members`,
    {
      method: "POST",
      body: JSON.stringify({ email: `smoke-recover-${suffix}@example.com`, role: "editor" })
    },
    cookie
  )
  const workspaceRemovalImpact = await request<{
    type: "memberRemoval"
    before: {
      workspaceRole: string
      appMembers: Array<{ appId: string; role: string }>
      tableMembers: Array<{ tableId: string; role: string }>
    }
    delta: { appMembersRemoved: number; tableMembersRemoved: number }
    rollback: { supported: boolean }
  }>(
    `/api/workspaces/${workspace.data.workspace.id}/permissions/impact`,
    {
      method: "POST",
      body: JSON.stringify({ type: "memberRemoval", member: { userId: recoverRegistered.data.user.id } })
    },
    cookie
  )
  if (
    workspaceRemovalImpact.data.before.workspaceRole !== "viewer" ||
    workspaceRemovalImpact.data.delta.appMembersRemoved !== 1 ||
    workspaceRemovalImpact.data.delta.tableMembersRemoved !== 1 ||
    !workspaceRemovalImpact.data.before.appMembers.some((grant) => grant.appId === app.data.app.id && grant.role === "viewer") ||
    !workspaceRemovalImpact.data.before.tableMembers.some((grant) => grant.tableId === table.data.table.id && grant.role === "editor") ||
    !workspaceRemovalImpact.data.rollback.supported
  ) {
    throw new Error("Workspace member removal impact preview did not include app/table grants")
  }
  await request(
    `/api/workspaces/${workspace.data.workspace.id}/members`,
    {
      method: "DELETE",
      body: JSON.stringify({ email: `smoke-recover-${suffix}@example.com` })
    },
    cookie
  )
  const appAfterWorkspaceRemoval = await request<{ app: { members: Array<{ user: { email: string } }> } }>(`/api/apps/${app.data.app.id}`, {}, cookie)
  if (appAfterWorkspaceRemoval.data.app.members.some((member) => member.user.email === `smoke-recover-${suffix}@example.com`)) {
    throw new Error("Workspace member removal did not clear app member grant")
  }
  const tableAfterWorkspaceRemoval = await request<{ table: { members: Array<{ user: { email: string } }> } }>(`/api/tables/${table.data.table.id}`, {}, cookie)
  if (tableAfterWorkspaceRemoval.data.table.members.some((member) => member.user.email === `smoke-recover-${suffix}@example.com`)) {
    throw new Error("Workspace member removal did not clear table member grant")
  }
  const workspaceRemovalRollbackAudit = await request<{ items: Array<{ id: string; action: string; payload: Record<string, unknown> }> }>(
    `/api/workspaces/${workspace.data.workspace.id}/permissions/audit?action=member.removed&q=${encodeURIComponent(`smoke-recover-${suffix}@example.com`)}`,
    {},
    cookie
  )
  const workspaceRemovalRollbackActivity = workspaceRemovalRollbackAudit.data.items.find((activity) => activity.payload.email === `smoke-recover-${suffix}@example.com`)
  const workspaceRemovalBefore = objectValue(workspaceRemovalRollbackActivity?.payload.before)
  const removedAppGrants = Array.isArray(workspaceRemovalBefore?.appMembers) ? workspaceRemovalBefore.appMembers : []
  const removedTableGrants = Array.isArray(workspaceRemovalBefore?.tableMembers) ? workspaceRemovalBefore.tableMembers : []
  if (
    !workspaceRemovalRollbackActivity ||
    !removedAppGrants.some((grant) => objectValue(grant)?.appId === app.data.app.id && objectValue(grant)?.role === "viewer") ||
    !removedTableGrants.some((grant) => objectValue(grant)?.tableId === table.data.table.id && objectValue(grant)?.role === "editor")
  ) {
    throw new Error("Workspace member removal audit did not snapshot app/table grants")
  }
  await request(`/api/workspaces/${workspace.data.workspace.id}/permissions/audit/${workspaceRemovalRollbackActivity.id}/rollback`, { method: "POST" }, cookie)
  const workspaceAfterRemovalRollback = await request<{ workspace: { members: Array<{ userId: string; role: string }> } }>(`/api/workspaces/${workspace.data.workspace.id}`, {}, cookie)
  if (!workspaceAfterRemovalRollback.data.workspace.members.some((member) => member.userId === recoverRegistered.data.user.id && member.role === "viewer")) {
    throw new Error("Workspace member removal rollback did not restore workspace member")
  }
  const appAfterWorkspaceRemovalRollback = await request<{ app: { members: Array<{ role: string; user: { email: string } }> } }>(`/api/apps/${app.data.app.id}`, {}, cookie)
  if (!appAfterWorkspaceRemovalRollback.data.app.members.some((member) => member.user.email === `smoke-recover-${suffix}@example.com` && member.role === "viewer")) {
    throw new Error("Workspace member removal rollback did not restore app member grant")
  }
  const tableAfterWorkspaceRemovalRollback = await request<{ table: { members: Array<{ role: string; user: { email: string } }> } }>(`/api/tables/${table.data.table.id}`, {}, cookie)
  if (!tableAfterWorkspaceRemovalRollback.data.table.members.some((member) => member.user.email === `smoke-recover-${suffix}@example.com` && member.role === "editor")) {
    throw new Error("Workspace member removal rollback did not restore table member grant")
  }
  const privateAppImpact = await request<{
    type: string
    before: { visible: boolean; actions: string[] }
    after: { visible: boolean; actions: string[] }
    delta: { actionsRemoved: string[]; visibilityChanged: boolean; dashboardChanged: boolean }
  }>(
    `/api/workspaces/${workspace.data.workspace.id}/permissions/impact`,
    {
      method: "POST",
      body: JSON.stringify({ type: "appAccess", app: { userId: viewerRegistered.data.user.id, appId: app.data.app.id, appAccess: { visibility: "private" } } })
    },
    cookie
  )
  if (
    privateAppImpact.data.type !== "appAccess" ||
    !privateAppImpact.data.before.visible ||
    privateAppImpact.data.after.visible ||
    !privateAppImpact.data.delta.visibilityChanged ||
    !privateAppImpact.data.delta.actionsRemoved.includes("read")
  ) {
    throw new Error("App access impact preview did not calculate private app impact")
  }
  await request(
    `/api/apps/${app.data.app.id}/access`,
    {
      method: "PATCH",
      body: JSON.stringify({ visibility: "private" })
    },
    cookie
  )
  await expectRequestFailure(`/api/apps/${app.data.app.id}`, {}, viewerRegistered.cookie, 403, "FORBIDDEN")
  await expectRequestFailure(`/api/apps/${app.data.app.id}/dashboard?limit=4`, {}, viewerRegistered.cookie, 403, "FORBIDDEN")
  const appMemberImpact = await request<{
    type: string
    before: { visible: boolean; actions: string[] }
    after: { visible: boolean; actions: string[] }
    delta: { actionsAdded: string[]; visibilityChanged: boolean; dashboardChanged: boolean }
  }>(
    `/api/workspaces/${workspace.data.workspace.id}/permissions/impact`,
    {
      method: "POST",
      body: JSON.stringify({ type: "appMember", appMember: { userId: viewerRegistered.data.user.id, appId: app.data.app.id, role: "viewer" } })
    },
    cookie
  )
  if (
    appMemberImpact.data.type !== "appMember" ||
    appMemberImpact.data.before.visible ||
    !appMemberImpact.data.after.visible ||
    !appMemberImpact.data.delta.visibilityChanged ||
    !appMemberImpact.data.delta.actionsAdded.includes("read") ||
    !appMemberImpact.data.delta.actionsAdded.includes("dashboard")
  ) {
    throw new Error("App member impact preview did not calculate explicit app grant impact")
  }
  const appMember = await request<{ member: { role: string; user: { email: string } } }>(
    `/api/apps/${app.data.app.id}/members`,
    {
      method: "POST",
      body: JSON.stringify({ email: `smoke-viewer-${suffix}@example.com`, role: "viewer" })
    },
    cookie
  )
  if (appMember.data.member.role !== "viewer" || appMember.data.member.user.email !== `smoke-viewer-${suffix}@example.com`) {
    throw new Error("App member upsert smoke failed")
  }
  await request(`/api/apps/${app.data.app.id}`, {}, viewerRegistered.cookie)
  const appDashboardPolicyImpact = await request<{
    type: string
    before: { visible: boolean; actions: string[] }
    after: { visible: boolean; actions: string[] }
    delta: { actionsRemoved: string[]; dashboardChanged: boolean }
  }>(
    `/api/workspaces/${workspace.data.workspace.id}/permissions/impact`,
    {
      method: "POST",
      body: JSON.stringify({ type: "appAccess", app: { userId: viewerRegistered.data.user.id, appId: app.data.app.id, appAccess: { dashboardPolicy: "managers" } } })
    },
    cookie
  )
  if (
    appDashboardPolicyImpact.data.type !== "appAccess" ||
    !appDashboardPolicyImpact.data.before.actions.includes("dashboard") ||
    appDashboardPolicyImpact.data.after.actions.includes("dashboard") ||
    !appDashboardPolicyImpact.data.delta.dashboardChanged ||
    !appDashboardPolicyImpact.data.delta.actionsRemoved.includes("dashboard")
  ) {
    throw new Error("App access impact preview did not calculate dashboard policy impact")
  }
  await request(
    `/api/apps/${app.data.app.id}/access`,
    {
      method: "PATCH",
      body: JSON.stringify({ dashboardPolicy: "managers" })
    },
    cookie
  )
  await expectRequestFailure(`/api/apps/${app.data.app.id}/dashboard?limit=4`, {}, viewerRegistered.cookie, 403, "FORBIDDEN")
  const appDashboardPolicyOverview = await request<{
    audit: Array<{ action: string; payload: Record<string, unknown> }>
    preview: { apps: Array<{ id: string; dashboardPolicy: string; actions: string[] }> }
  }>(`/api/workspaces/${workspace.data.workspace.id}/permissions?userId=${viewerRegistered.data.user.id}`, {}, cookie)
  const dashboardPolicyApp = appDashboardPolicyOverview.data.preview.apps.find((item) => item.id === app.data.app.id)
  if (!dashboardPolicyApp || dashboardPolicyApp.dashboardPolicy !== "managers" || dashboardPolicyApp.actions.includes("dashboard")) {
    throw new Error("Permission center did not apply app dashboard policy")
  }
  if (!appDashboardPolicyOverview.data.audit.some((activity) => activity.action === "app.access.updated" && activity.payload.dashboardPolicy === "managers" && hasAuditChange(activity.payload, "dashboardPolicy", "members", "managers"))) {
    throw new Error("Permission center audit missed app dashboard policy edit")
  }
  await request(
    `/api/apps/${app.data.app.id}/access`,
    {
      method: "PATCH",
      body: JSON.stringify({ dashboardPolicy: "members" })
    },
    cookie
  )
  const appPageCopyPolicyImpact = await request<{
    type: string
    before: { visible: boolean; actions: string[] }
    after: { visible: boolean; actions: string[] }
    delta: { actionsRemoved: string[]; copyChanged: boolean }
  }>(
    `/api/workspaces/${workspace.data.workspace.id}/permissions/impact`,
    {
      method: "POST",
      body: JSON.stringify({ type: "appAccess", app: { userId: registered.data.user.id, appId: app.data.app.id, appAccess: { pageCopyPolicy: "disabled" } } })
    },
    cookie
  )
  if (
    appPageCopyPolicyImpact.data.type !== "appAccess" ||
    !appPageCopyPolicyImpact.data.before.actions.includes("copy") ||
    appPageCopyPolicyImpact.data.after.actions.includes("copy") ||
    !appPageCopyPolicyImpact.data.delta.copyChanged ||
    !appPageCopyPolicyImpact.data.delta.actionsRemoved.includes("copy")
  ) {
    throw new Error("App access impact preview did not calculate page copy policy impact")
  }
  await request(
    `/api/apps/${app.data.app.id}/access`,
    {
      method: "PATCH",
      body: JSON.stringify({ pageCopyPolicy: "disabled" })
    },
    cookie
  )
  await expectRequestFailure(
    `/api/app-pages/${appPageId}/duplicate`,
    { method: "POST", body: JSON.stringify({ name: "Disabled App Page Copy" }) },
    cookie,
    403,
    "FORBIDDEN"
  )
  const appPageCopyPolicyOverview = await request<{
    audit: Array<{ action: string; payload: Record<string, unknown> }>
    preview: { apps: Array<{ id: string; pageCopyPolicy: string; actions: string[] }> }
  }>(`/api/workspaces/${workspace.data.workspace.id}/permissions`, {}, cookie)
  const pageCopyPolicyApp = appPageCopyPolicyOverview.data.preview.apps.find((item) => item.id === app.data.app.id)
  if (!pageCopyPolicyApp || pageCopyPolicyApp.pageCopyPolicy !== "disabled" || pageCopyPolicyApp.actions.includes("copy")) {
    throw new Error("Permission center did not apply app page copy policy")
  }
  if (!appPageCopyPolicyOverview.data.audit.some((activity) => activity.action === "app.access.updated" && activity.payload.pageCopyPolicy === "disabled" && hasAuditChange(activity.payload, "pageCopyPolicy", "managers", "disabled"))) {
    throw new Error("Permission center audit missed app page copy policy edit")
  }
  await request(
    `/api/apps/${app.data.app.id}/access`,
    {
      method: "PATCH",
      body: JSON.stringify({ pageCopyPolicy: "managers" })
    },
    cookie
  )
  await request(
    `/api/tables/${table.data.table.id}/access`,
    {
      method: "PATCH",
      body: JSON.stringify({ visibility: "private" })
    },
    cookie
  )
  await expectRequestFailure(`/api/tables/${table.data.table.id}/records`, {}, viewerRegistered.cookie, 403, "FORBIDDEN")
  await expectRequestFailure(`/api/tables/${table.data.table.id}/activities?pageSize=5`, {}, viewerRegistered.cookie, 403, "FORBIDDEN")
  const viewerDashboardWithoutTable = await request<{ totals: { tableCount: number } }>(
    `/api/apps/${app.data.app.id}/dashboard?limit=4`,
    {},
    viewerRegistered.cookie
  )
  if (viewerDashboardWithoutTable.data.totals.tableCount !== 0) {
    throw new Error("App dashboard leaked private table data")
  }
  const viewerWorkspaceActivities = await request<{ items: Array<{ table?: { id: string } | null }> }>(
    `/api/workspaces/${workspace.data.workspace.id}/activities?pageSize=100`,
    {},
    viewerRegistered.cookie
  )
  if (viewerWorkspaceActivities.data.items.some((activity) => activity.table?.id === table.data.table.id)) {
    throw new Error("Workspace activity leaked private table data")
  }
  const tableMember = await request<{ member: { role: string; user: { email: string } } }>(
    `/api/tables/${table.data.table.id}/members`,
    {
      method: "POST",
      body: JSON.stringify({ email: `smoke-viewer-${suffix}@example.com`, role: "viewer" })
    },
    cookie
  )
  if (tableMember.data.member.role !== "viewer" || tableMember.data.member.user.email !== `smoke-viewer-${suffix}@example.com`) {
    throw new Error("Table member upsert smoke failed")
  }
  const viewerTable = await request<{ table: { fields: Array<{ id: string }>; base: { tables: Array<{ fields?: Array<{ id: string }> }> } } }>(
    `/api/tables/${table.data.table.id}`,
    {},
    viewerRegistered.cookie
  )
  if (viewerTable.data.table.fields.some((field) => field.id === secretField.data.field.id)) {
    throw new Error("Private field leaked in table schema")
  }
  if (viewerTable.data.table.base.tables.some((item) => item.fields?.some((field) => field.id === secretField.data.field.id))) {
    throw new Error("Private field leaked in base table schema")
  }
  const privateViewImpact = await request<{
    type: string
    before: { views: { visible: number; total: number } }
    after: { views: { visible: number; total: number } }
    delta: { views: number }
  }>(
    `/api/workspaces/${workspace.data.workspace.id}/permissions/impact`,
    {
      method: "POST",
      body: JSON.stringify({ type: "viewAccess", view: { userId: viewerRegistered.data.user.id, tableId: table.data.table.id, viewId: formView.id, visibility: "private" } })
    },
    cookie
  )
  if (privateViewImpact.data.type !== "viewAccess" || privateViewImpact.data.after.views.visible >= privateViewImpact.data.before.views.visible || privateViewImpact.data.delta.views >= 0) {
    throw new Error("View visibility impact preview did not calculate private view impact")
  }
  await request(`/api/views/${formView.id}`, { method: "PATCH", body: JSON.stringify({ visibility: "private" }) }, cookie)
  const viewerTableWithoutPrivateView = await request<{ table: { views: Array<{ id: string }>; base: { tables: Array<{ views?: Array<{ id: string }> }> } } }>(
    `/api/tables/${table.data.table.id}`,
    {},
    viewerRegistered.cookie
  )
  if (viewerTableWithoutPrivateView.data.table.views.some((view) => view.id === formView.id)) {
    throw new Error("Private view leaked in table schema")
  }
  if (viewerTableWithoutPrivateView.data.table.base.tables.some((item) => item.views?.some((view) => view.id === formView.id))) {
    throw new Error("Private view leaked in base table schema")
  }
  await expectRequestFailure(`/api/tables/${table.data.table.id}/records?viewId=${formView.id}`, {}, viewerRegistered.cookie, 403, "FORBIDDEN")
  await expectRequestFailure(`/api/views/${formView.id}/exports`, { method: "POST" }, viewerRegistered.cookie, 403, "FORBIDDEN")
  const privateViewPermissionOverview = await request<{
    audit: Array<{ action: string; payload: Record<string, unknown> }>
    preview: {
      tables: Array<{
        id: string
        views: { total: number; visible: number; items: Array<{ id: string; visibility: string; visible: boolean; reason?: string | null }> }
      }>
    }
  }>(`/api/workspaces/${workspace.data.workspace.id}/permissions?userId=${viewerRegistered.data.user.id}`, {}, cookie)
  const privateViewPermissionTable = privateViewPermissionOverview.data.preview.tables.find((item) => item.id === table.data.table.id)
  const privateViewPreview = privateViewPermissionTable?.views.items.find((view) => view.id === formView.id)
  if (!privateViewPreview || privateViewPreview.visibility !== "private" || privateViewPreview.visible || !privateViewPreview.reason) {
    throw new Error("Permission center did not explain private view visibility")
  }
  if (!privateViewPermissionOverview.data.audit.some((activity) => activity.action === "view.updated" && activity.payload.viewId === formView.id && activity.payload.visibility === "private" && hasAuditChange(activity.payload, "visibility", "workspace", "private"))) {
    throw new Error("Permission center audit missed view visibility edit")
  }
  await request(`/api/views/${formView.id}`, { method: "PATCH", body: JSON.stringify({ visibility: "workspace" }) }, cookie)
  const viewerRecords = await request<{ fields: Array<{ id: string }>; items: Array<{ values: Record<string, unknown> }> }>(
    `/api/tables/${table.data.table.id}/records`,
    {},
    viewerRegistered.cookie
  )
  if (viewerRecords.data.fields.some((field) => field.id === secretField.data.field.id)) throw new Error("Private field leaked in records field list")
  if (viewerRecords.data.items.some((record) => secretField.data.field.id in record.values)) throw new Error("Private field value leaked in record list")
  const viewerCsv = await request<string>(`/api/views/${formView.id}/exports`, { method: "POST" }, viewerRegistered.cookie)
  if (viewerCsv.data.includes("内部成本") || viewerCsv.data.includes("999")) throw new Error("Private field leaked in CSV export")
  const attachmentField = await request<{ field: { id: string; type: string } }>(
    `/api/tables/${table.data.table.id}/fields`,
    {
      method: "POST",
      body: JSON.stringify({ name: "附件", type: "attachment" })
    },
    cookie
  )
  if (attachmentField.data.field.type !== "attachment") throw new Error("Attachment field create smoke failed")
  const attachmentForm = new FormData()
  attachmentForm.set("workspaceId", workspace.data.workspace.id)
  attachmentForm.set("file", new Blob(["Smoke attachment secret"], { type: "text/plain" }), "smoke-attachment.txt")
  const uploadedAttachment = await request<{ file: { id: string; filename: string } }>("/api/files/upload", { method: "POST", body: attachmentForm }, cookie)
  await request<{ record: { id: string } }>(
    `/api/tables/${table.data.table.id}/records`,
    {
      method: "POST",
      body: JSON.stringify({ values: { [primary.id]: "Attachment Smoke Record", [attachmentField.data.field.id]: [uploadedAttachment.data.file.id] } })
    },
    cookie
  )
  const attachmentDownload = await requestText(`/api/files/${uploadedAttachment.data.file.id}/download`, {}, viewerRegistered.cookie)
  if (attachmentDownload.text !== "Smoke attachment secret") throw new Error("Attachment download did not return uploaded content")
  await request(
    `/api/tables/${table.data.table.id}/members`,
    {
      method: "POST",
      body: JSON.stringify({ email: `smoke-editor-${suffix}@example.com`, role: "editor" })
    },
    cookie
  )
  await expectRequestFailure(`/api/views/${formView.id}/duplicate`, { method: "POST" }, editorRegistered.cookie, 403, "FORBIDDEN")
  await request(
    `/api/tables/${table.data.table.id}/access`,
    {
      method: "PATCH",
      body: JSON.stringify({ copyPolicy: "members" })
    },
    cookie
  )
  const editorDuplicatedView = await request<{ view: { id: string; name: string } }>(`/api/views/${formView.id}/duplicate`, { method: "POST" }, editorRegistered.cookie)
  if (!editorDuplicatedView.data.view.id || !editorDuplicatedView.data.view.name.includes("副本")) {
    throw new Error("Editor view copy did not follow table copy policy")
  }
  await request(`/api/views/${editorDuplicatedView.data.view.id}`, { method: "DELETE" }, cookie)
  const disabledAutomation = await request<{ rule: { id: string } }>(
    `/api/tables/${table.data.table.id}/automations`,
    {
      method: "POST",
      body: JSON.stringify({
        name: "Disabled automation guard",
        trigger: "record.created",
        conditions: { operator: "and", conditions: [{ fieldId: primary.id, operator: "equals", value: "Disabled Automation Record" }] },
        actions: [{ type: "addComment", body: "Disabled automation should not run" }]
      })
    },
    cookie
  )
  await request(
    `/api/tables/${table.data.table.id}/access`,
    {
      method: "PATCH",
      body: JSON.stringify({ automationPolicy: "disabled" })
    },
    cookie
  )
  await expectRequestFailure(
    `/api/tables/${table.data.table.id}/automations`,
    { method: "POST", body: JSON.stringify({ name: "Blocked owner automation", actions: [{ type: "addComment", body: "blocked" }] }) },
    cookie,
    403,
    "FORBIDDEN"
  )
  await request<{ record: { id: string } }>(
    `/api/tables/${table.data.table.id}/records`,
    {
      method: "POST",
      body: JSON.stringify({ values: { [primary.id]: "Disabled Automation Record" } })
    },
    cookie
  )
  const disabledAutomationRuns = await request<{ runs: Array<{ status: string }>; total: number }>(`/api/automations/${disabledAutomation.data.rule.id}/runs`, {}, cookie)
  if (disabledAutomationRuns.data.total !== 0 || disabledAutomationRuns.data.runs.length !== 0) {
    throw new Error("Disabled automation policy did not stop enabled rules from running")
  }
  await request(
    `/api/tables/${table.data.table.id}/access`,
    {
      method: "PATCH",
      body: JSON.stringify({ importPolicy: "managers", exportPolicy: "managers", downloadPolicy: "managers", deletePolicy: "managers", copyPolicy: "managers", automationPolicy: "managers" })
    },
    cookie
  )
  const deletePolicyGuardRecord = await request<{ record: { id: string } }>(
    `/api/tables/${table.data.table.id}/records`,
    {
      method: "POST",
      body: JSON.stringify({ values: { [primary.id]: "Delete Policy Guard" } })
    },
    cookie
  )
  const deletePolicyBatchGuardRecords = await request<{ records: Array<{ id: string }> }>(
    `/api/tables/${table.data.table.id}/records/batch-create`,
    {
      method: "POST",
      body: JSON.stringify({
        records: [{ values: { [primary.id]: "Delete Policy Batch Guard" } }]
      })
    },
    cookie
  )
  await expectRequestFailure(
    `/api/tables/${table.data.table.id}/imports`,
    { method: "POST", body: JSON.stringify({ csv: "名称\n导入应被拒绝", createMissingFields: false }) },
    editorRegistered.cookie,
    403,
    "FORBIDDEN"
  )
  await expectRequestFailure(`/api/views/${formView.id}/exports`, { method: "POST" }, viewerRegistered.cookie, 403, "FORBIDDEN")
  await expectRequestFailure(`/api/files/${uploadedAttachment.data.file.id}/download`, {}, viewerRegistered.cookie, 403, "FORBIDDEN")
  await expectRequestFailure(`/api/views/${formView.id}/duplicate`, { method: "POST" }, editorRegistered.cookie, 403, "FORBIDDEN")
  await expectRequestFailure(`/api/records/${deletePolicyGuardRecord.data.record.id}`, { method: "DELETE" }, editorRegistered.cookie, 403, "FORBIDDEN")
  await expectRequestFailure(
    `/api/tables/${table.data.table.id}/records/batch-delete`,
    { method: "DELETE", body: JSON.stringify({ ids: deletePolicyBatchGuardRecords.data.records.map((record) => record.id) }) },
    editorRegistered.cookie,
    403,
    "FORBIDDEN"
  )
  await expectRequestFailure(`/api/workspaces/${workspace.data.workspace.id}/permissions`, {}, viewerRegistered.cookie, 403, "FORBIDDEN")
  const editorDeletePolicyOverview = await request<{
    preview: {
      tables: Array<{
        id: string
        tableRole: string | null
        deletePolicy: string
        actions: string[]
      }>
    }
  }>(`/api/workspaces/${workspace.data.workspace.id}/permissions?userId=${editorRegistered.data.user.id}`, {}, cookie)
  const editorDeletePolicyTable = editorDeletePolicyOverview.data.preview.tables.find((item) => item.id === table.data.table.id)
  if (editorDeletePolicyTable?.tableRole !== "editor" || editorDeletePolicyTable.deletePolicy !== "managers" || editorDeletePolicyTable.actions.includes("delete")) {
    throw new Error("Permission center did not apply record delete policy to table editor actions")
  }
  const viewerPermissionOverview = await request<{
    members: Array<{ userId: string; role: string }>
    audit: Array<{ id: string; action: string; payload: Record<string, unknown> }>
    preview: {
      workspaceRole: string
      workspaceActions: string[]
      apps: Array<{ id: string; visible: boolean; actions: string[] }>
      tables: Array<{
        id: string
        visible: boolean
        recordScope: string
        recordOwnerFieldId?: string | null
        importPolicy: string
        exportPolicy: string
        downloadPolicy: string
        deletePolicy: string
        copyPolicy: string
        automationPolicy: string
        sharePolicy: string
        actions: string[]
        tableRole: string | null
        fields: {
          total: number
          visible: number
          items: Array<{ id: string; name: string; visibility: string; visible: boolean }>
          userOptions: Array<{ id: string; name: string }>
          hidden: Array<{ id: string; name: string; reason: string }>
        }
        views: { total: number; visible: number; items: Array<{ id: string; visibility: string; visible: boolean }> }
        records: { total: number; visible: number }
      }>
    }
  }>(`/api/workspaces/${workspace.data.workspace.id}/permissions?userId=${viewerRegistered.data.user.id}`, {}, cookie)
  const viewerPermissionMember = viewerPermissionOverview.data.members.find((member) => member.userId === viewerRegistered.data.user.id)
  if (viewerPermissionMember?.role !== "viewer" || viewerPermissionOverview.data.preview.workspaceRole !== "viewer") {
    throw new Error("Permission center did not identify selected workspace viewer")
  }
  if (viewerPermissionOverview.data.preview.workspaceActions.includes("manage")) {
    throw new Error("Permission center leaked workspace manage action to viewer")
  }
  const viewerPermissionApp = viewerPermissionOverview.data.preview.apps.find((item) => item.id === app.data.app.id)
  if (!viewerPermissionApp?.visible || !viewerPermissionApp.actions.includes("read")) {
    throw new Error("Permission center missed explicit app viewer access")
  }
  const viewerPermissionTable = viewerPermissionOverview.data.preview.tables.find((item) => item.id === table.data.table.id)
  if (
    !viewerPermissionTable?.visible ||
    viewerPermissionTable.tableRole !== "viewer" ||
    !viewerPermissionTable.actions.includes("read") ||
    viewerPermissionTable.actions.includes("update")
  ) {
    throw new Error("Permission center did not summarize table viewer access correctly")
  }
  if (viewerPermissionTable.actions.includes("import") || viewerPermissionTable.importPolicy !== "managers") {
    throw new Error("Permission center did not apply import policy to table viewer actions")
  }
  if (viewerPermissionTable.actions.includes("export") || viewerPermissionTable.exportPolicy !== "managers") {
    throw new Error("Permission center did not apply export policy to table viewer actions")
  }
  if (viewerPermissionTable.actions.includes("download") || viewerPermissionTable.downloadPolicy !== "managers") {
    throw new Error("Permission center did not apply attachment download policy to table viewer actions")
  }
  if (viewerPermissionTable.actions.includes("delete") || viewerPermissionTable.deletePolicy !== "managers") {
    throw new Error("Permission center did not apply record delete policy to table viewer actions")
  }
  if (viewerPermissionTable.actions.includes("copy") || viewerPermissionTable.copyPolicy !== "managers") {
    throw new Error("Permission center did not apply copy policy to table viewer actions")
  }
  if (viewerPermissionTable.actions.includes("automate") || viewerPermissionTable.automationPolicy !== "managers") {
    throw new Error("Permission center did not apply automation policy to table viewer actions")
  }
  if (!viewerPermissionOverview.data.audit.some((activity) => activity.action === "table.access.updated" && activity.payload.importPolicy === "managers" && hasAuditChange(activity.payload, "importPolicy", "members", "managers"))) {
    throw new Error("Permission center audit missed import policy edit")
  }
  if (!viewerPermissionOverview.data.audit.some((activity) => activity.action === "table.access.updated" && activity.payload.exportPolicy === "managers" && hasAuditChange(activity.payload, "exportPolicy", "members", "managers"))) {
    throw new Error("Permission center audit missed export policy edit")
  }
  if (!viewerPermissionOverview.data.audit.some((activity) => activity.action === "table.access.updated" && activity.payload.downloadPolicy === "managers" && hasAuditChange(activity.payload, "downloadPolicy", "members", "managers"))) {
    throw new Error("Permission center audit missed attachment download policy edit")
  }
  const deletePolicyAuditActivity = viewerPermissionOverview.data.audit.find((activity) => activity.action === "table.access.updated" && activity.payload.deletePolicy === "managers" && hasAuditChange(activity.payload, "deletePolicy", "members", "managers"))
  if (!deletePolicyAuditActivity) {
    throw new Error("Permission center audit missed record delete policy edit")
  }
  if (!viewerPermissionOverview.data.audit.some((activity) => activity.action === "table.access.updated" && activity.payload.copyPolicy === "managers" && hasAuditChange(activity.payload, "copyPolicy", "members", "managers"))) {
    throw new Error("Permission center audit missed copy policy edit")
  }
  if (!viewerPermissionOverview.data.audit.some((activity) => activity.action === "table.access.updated" && activity.payload.automationPolicy === "managers" && hasAuditChange(activity.payload, "automationPolicy", "disabled", "managers"))) {
    throw new Error("Permission center audit missed automation policy edit")
  }
  if (!viewerPermissionTable.fields.hidden.some((field) => field.id === secretField.data.field.id && field.reason)) {
    throw new Error("Permission center did not explain hidden private field")
  }
  const viewerSecretFieldPreview = viewerPermissionTable.fields.items.find((field) => field.id === secretField.data.field.id)
  if (!viewerSecretFieldPreview || viewerSecretFieldPreview.visibility !== "private" || viewerSecretFieldPreview.visible) {
    throw new Error("Permission center field matrix did not mark private field as hidden")
  }
  if (viewerPermissionTable.records.total < 1 || viewerPermissionTable.records.visible < 1) {
    throw new Error("Permission center did not count visible records for table viewer")
  }
  if (viewerPermissionTable.views.visible !== viewerPermissionTable.views.total || !viewerPermissionTable.views.items.some((view) => view.id === formView.id && view.visible)) {
    throw new Error("Permission center did not restore workspace-visible view")
  }
  await request(`/api/workspaces/${workspace.data.workspace.id}/permissions/audit/${deletePolicyAuditActivity.id}/rollback`, { method: "POST" }, cookie)
  const deletePolicyRollbackOverview = await request<{
    preview: {
      tables: Array<{
        id: string
        deletePolicy: string
        actions: string[]
      }>
    }
  }>(`/api/workspaces/${workspace.data.workspace.id}/permissions?userId=${editorRegistered.data.user.id}`, {}, cookie)
  const deletePolicyRollbackTable = deletePolicyRollbackOverview.data.preview.tables.find((item) => item.id === table.data.table.id)
  if (deletePolicyRollbackTable?.deletePolicy !== "members" || !deletePolicyRollbackTable.actions.includes("delete")) {
    throw new Error("Permission audit rollback did not restore record delete policy")
  }
  await request(
    `/api/tables/${table.data.table.id}/access`,
    {
      method: "PATCH",
      body: JSON.stringify({ importPolicy: "members", exportPolicy: "members", downloadPolicy: "members", deletePolicy: "members", copyPolicy: "managers", automationPolicy: "managers" })
    },
    cookie
  )
  const fieldVisibilityImpact = await request<{
    type: string
    before: { fields: { visible: number; total: number } }
    after: { fields: { visible: number; total: number } }
    delta: { fields: number }
  }>(
    `/api/workspaces/${workspace.data.workspace.id}/permissions/impact`,
    {
      method: "POST",
      body: JSON.stringify({ type: "fieldAccess", field: { userId: viewerRegistered.data.user.id, tableId: table.data.table.id, fieldId: secretField.data.field.id, fieldAccess: { visibility: "workspace", readRoles: null } } })
    },
    cookie
  )
  if (fieldVisibilityImpact.data.type !== "fieldAccess" || fieldVisibilityImpact.data.after.fields.visible <= fieldVisibilityImpact.data.before.fields.visible || fieldVisibilityImpact.data.delta.fields <= 0) {
    throw new Error("Field visibility impact preview did not calculate field visibility impact")
  }
  await request(`/api/fields/${secretField.data.field.id}`, { method: "PATCH", body: JSON.stringify({ visibility: "workspace" }) }, cookie)
  const visibleFieldPermissionOverview = await request<{
    audit: Array<{ action: string; payload: Record<string, unknown> }>
    preview: {
      tables: Array<{
        id: string
        fields: {
          items: Array<{
            id: string
            visibility: string
            visible: boolean
            structure: { deleteState: string; deleteReason: string; dependencyCount: number; typeConfigReason: string }
          }>
          hidden: Array<{ id: string }>
        }
      }>
    }
  }>(`/api/workspaces/${workspace.data.workspace.id}/permissions?userId=${viewerRegistered.data.user.id}`, {}, cookie)
  const visibleFieldPermissionTable = visibleFieldPermissionOverview.data.preview.tables.find((item) => item.id === table.data.table.id)
  const visibleSecretFieldPreview = visibleFieldPermissionTable?.fields.items.find((field) => field.id === secretField.data.field.id)
  if (!visibleSecretFieldPreview?.visible || visibleSecretFieldPreview.visibility !== "workspace" || visibleFieldPermissionTable?.fields.hidden.some((field) => field.id === secretField.data.field.id)) {
    throw new Error("Permission center field matrix did not reflect field visibility edit")
  }
  if (!visibleFieldPermissionOverview.data.audit.some((activity) => activity.action === "field.updated" && activity.payload.fieldId === secretField.data.field.id && activity.payload.visibility === "workspace" && hasAuditChange(activity.payload, "visibility", "private", "workspace"))) {
    throw new Error("Permission center audit missed field visibility edit")
  }
  const primaryStructurePreview = visibleFieldPermissionTable?.fields.items.find((field) => field.id === primary.id)
  const quantityStructurePreview = visibleFieldPermissionTable?.fields.items.find((field) => field.id === quantityField.data.field.id)
  const formulaStructurePreview = visibleFieldPermissionTable?.fields.items.find((field) => field.id === formulaField.data.field.id)
  if (primaryStructurePreview?.structure.deleteState !== "blocked" || !primaryStructurePreview.structure.deleteReason.includes("主字段")) {
    throw new Error("Permission center did not expose primary field deletion boundary")
  }
  if (!quantityStructurePreview || quantityStructurePreview.structure.dependencyCount < 1 || !quantityStructurePreview.structure.deleteReason.includes("依赖")) {
    throw new Error("Permission center did not expose dependent field deletion boundary")
  }
  if (!formulaStructurePreview?.structure.typeConfigReason.includes("高风险配置")) {
    throw new Error("Permission center did not expose derived field high-risk config boundary")
  }
  const roleMatrixField = await request<{ field: { id: string; rolePolicies: Array<{ role: string; canRead: boolean; canUpdate: boolean; canManage: boolean }> } }>(
    `/api/tables/${table.data.table.id}/fields`,
    {
      method: "POST",
      body: JSON.stringify({ name: "角色矩阵字段", type: "text", readRoles: ["editor", "manager"] })
    },
    cookie
  )
  if (
    !roleMatrixField.data.field.rolePolicies.some((policy) => policy.role === "editor" && policy.canRead) ||
    !roleMatrixField.data.field.rolePolicies.some((policy) => policy.role === "editor" && policy.canUpdate) ||
    !roleMatrixField.data.field.rolePolicies.some((policy) => policy.role === "manager" && policy.canManage) ||
    roleMatrixField.data.field.rolePolicies.some((policy) => policy.role === "viewer" && policy.canRead)
  ) {
    throw new Error("Field role matrix create smoke failed")
  }
  const roleMatrixViewerOverview = await request<{
    audit: Array<{ action: string; payload: Record<string, unknown> }>
    preview: {
      tables: Array<{
        id: string
        fields: { items: Array<{ id: string; policyMode: string; readRoles: string[]; updateRoles: string[]; manageRoles: string[]; visible: boolean }>; hidden: Array<{ id: string; reason: string }> }
      }>
    }
  }>(`/api/workspaces/${workspace.data.workspace.id}/permissions?userId=${viewerRegistered.data.user.id}`, {}, cookie)
  const roleMatrixViewerTable = roleMatrixViewerOverview.data.preview.tables.find((item) => item.id === table.data.table.id)
  const roleMatrixViewerField = roleMatrixViewerTable?.fields.items.find((field) => field.id === roleMatrixField.data.field.id)
  if (
    !roleMatrixViewerField ||
    roleMatrixViewerField.policyMode !== "role" ||
    roleMatrixViewerField.visible ||
    roleMatrixViewerField.readRoles.includes("viewer") ||
    roleMatrixViewerField.updateRoles.includes("viewer") ||
    !roleMatrixViewerField.updateRoles.includes("editor") ||
    !roleMatrixViewerField.manageRoles.includes("manager") ||
    !roleMatrixViewerField.readRoles.includes("editor") ||
    !roleMatrixViewerTable?.fields.hidden.some((field) => field.id === roleMatrixField.data.field.id && field.reason)
  ) {
    throw new Error("Permission center field role matrix did not hide viewer field")
  }
  if (!roleMatrixViewerOverview.data.audit.some((activity) => activity.action === "field.created" && activity.payload.fieldId === roleMatrixField.data.field.id && Array.isArray(activity.payload.readRoles))) {
    throw new Error("Permission center audit missed field role matrix create")
  }
  const fieldRoleImpact = await request<{
    type: string
    before: { fields: { visible: number; editable?: number; total: number } }
    after: { fields: { visible: number; editable?: number; total: number } }
    delta: { fields: number; editableFields?: number }
  }>(
    `/api/workspaces/${workspace.data.workspace.id}/permissions/impact`,
    {
      method: "POST",
      body: JSON.stringify({ type: "fieldAccess", field: { userId: viewerRegistered.data.user.id, tableId: table.data.table.id, fieldId: roleMatrixField.data.field.id, fieldAccess: { readRoles: ["viewer", "editor", "manager"] } } })
    },
    cookie
  )
  if (fieldRoleImpact.data.type !== "fieldAccess" || fieldRoleImpact.data.after.fields.visible <= fieldRoleImpact.data.before.fields.visible || fieldRoleImpact.data.delta.fields <= 0) {
    throw new Error("Field role matrix impact preview did not calculate role visibility impact")
  }
  const viewerRoleMatrixRecords = await request<{ fields: Array<{ id: string }> }>(`/api/tables/${table.data.table.id}/records`, {}, viewerRegistered.cookie)
  if (viewerRoleMatrixRecords.data.fields.some((field) => field.id === roleMatrixField.data.field.id)) {
    throw new Error("Field role matrix leaked viewer record field list")
  }
  await request(
    `/api/tables/${table.data.table.id}/members`,
    {
      method: "POST",
      body: JSON.stringify({ email: `smoke-editor-${suffix}@example.com`, role: "editor" })
    },
    cookie
  )
  const editorRoleMatrixRecords = await request<{ fields: Array<{ id: string }> }>(`/api/tables/${table.data.table.id}/records`, {}, editorRegistered.cookie)
  if (!editorRoleMatrixRecords.data.fields.some((field) => field.id === roleMatrixField.data.field.id)) {
    throw new Error("Field role matrix did not allow table editor")
  }
  const readOnlyMatrixField = await request<{ field: { id: string; name: string; sortOrder: number; rolePolicies: Array<{ role: string; canRead: boolean; canUpdate: boolean; canManage: boolean }> } }>(
    `/api/tables/${table.data.table.id}/fields`,
    {
      method: "POST",
      body: JSON.stringify({ name: "编辑受限字段", type: "text", readRoles: ["editor", "manager"], updateRoles: ["manager"] })
    },
    cookie
  )
  if (
    !readOnlyMatrixField.data.field.rolePolicies.some((policy) => policy.role === "editor" && policy.canRead && !policy.canUpdate) ||
    !readOnlyMatrixField.data.field.rolePolicies.some((policy) => policy.role === "manager" && policy.canRead && policy.canUpdate)
  ) {
    throw new Error("Field update matrix create smoke failed")
  }
  const editorFieldActionOverview = await request<{
    preview: {
      tables: Array<{
        id: string
        fields: { editable: number; manageable: number; items: Array<{ id: string; visible: boolean; editable: boolean; manageable: boolean; updateRoles: string[]; manageRoles: string[] }> }
      }>
    }
  }>(`/api/workspaces/${workspace.data.workspace.id}/permissions?userId=${editorRegistered.data.user.id}`, {}, cookie)
  const editorFieldActionTable = editorFieldActionOverview.data.preview.tables.find((item) => item.id === table.data.table.id)
  const editorReadOnlyField = editorFieldActionTable?.fields.items.find((field) => field.id === readOnlyMatrixField.data.field.id)
  if (!editorReadOnlyField?.visible || editorReadOnlyField.editable || editorReadOnlyField.updateRoles.includes("editor")) {
    throw new Error("Permission center did not mark field update matrix as read-only for editor")
  }
  await expectRequestFailure(
    `/api/records/${createdRecord.data.record.id}`,
    { method: "PATCH", body: JSON.stringify({ values: { [readOnlyMatrixField.data.field.id]: "editor should not write" } }) },
    editorRegistered.cookie,
    400,
    "BAD_REQUEST"
  )
  await request(
    `/api/fields/${readOnlyMatrixField.data.field.id}`,
    {
      method: "PATCH",
      body: JSON.stringify({ manageRoles: ["editor", "manager"] })
    },
    cookie
  )
  const delegatedFieldPolicyOverview = await request<{
    preview: {
      tables: Array<{
        id: string
        fields: { manageable: number; items: Array<{ id: string; editable: boolean; manageable: boolean; updateRoles: string[]; manageRoles: string[] }> }
      }>
    }
  }>(`/api/workspaces/${workspace.data.workspace.id}/permissions?userId=${editorRegistered.data.user.id}`, {}, cookie)
  const delegatedFieldPolicyTable = delegatedFieldPolicyOverview.data.preview.tables.find((item) => item.id === table.data.table.id)
  const delegatedReadOnlyField = delegatedFieldPolicyTable?.fields.items.find((field) => field.id === readOnlyMatrixField.data.field.id)
  if (!delegatedReadOnlyField?.manageable || delegatedReadOnlyField.editable || !delegatedReadOnlyField.manageRoles.includes("editor")) {
    throw new Error("Permission center did not mark delegated field policy manager correctly")
  }
  const editorPolicyPatch = await request<{ field: { id: string; rolePolicies: Array<{ role: string; canRead: boolean; canUpdate: boolean; canManage: boolean }> } }>(
    `/api/fields/${readOnlyMatrixField.data.field.id}`,
    {
      method: "PATCH",
      body: JSON.stringify({ updateRoles: ["editor", "manager"] })
    },
    editorRegistered.cookie
  )
  if (!editorPolicyPatch.data.field.rolePolicies.some((policy) => policy.role === "editor" && policy.canRead && policy.canUpdate && policy.canManage)) {
    throw new Error("Delegated field policy manager could not update field action roles")
  }
  const editorStructurePatch = await request<{ field: { id: string; name: string; sortOrder: number } }>(
    `/api/fields/${readOnlyMatrixField.data.field.id}`,
    {
      method: "PATCH",
      body: JSON.stringify({ name: "编辑受限字段（委派管理）", sortOrder: 8800 })
    },
    editorRegistered.cookie
  )
  if (editorStructurePatch.data.field.name !== "编辑受限字段（委派管理）" || editorStructurePatch.data.field.sortOrder !== 8800) {
    throw new Error("Delegated field manager could not update safe field structure settings")
  }
  const delegatedFieldStructureOverview = await request<{
    preview: {
      tables: Array<{
        id: string
        fields: { items: Array<{ id: string; name: string; sortOrder: number }> }
      }>
    }
  }>(`/api/workspaces/${workspace.data.workspace.id}/permissions?userId=${editorRegistered.data.user.id}`, {}, cookie)
  const delegatedStructurePreviewTable = delegatedFieldStructureOverview.data.preview.tables.find((item) => item.id === table.data.table.id)
  const delegatedStructurePreviewField = delegatedStructurePreviewTable?.fields.items.find((field) => field.id === readOnlyMatrixField.data.field.id)
  if (!delegatedStructurePreviewField || delegatedStructurePreviewField.name !== "编辑受限字段（委派管理）" || delegatedStructurePreviewField.sortOrder !== 8800) {
    throw new Error("Permission center overview did not expose delegated field safe structure settings")
  }
  const delegatedPrimaryTable = await request<{
    table: { id: string; fields: Array<{ id: string; name: string; isPrimary: boolean }> }
  }>(
    "/api/tables",
    {
      method: "POST",
      body: JSON.stringify({ baseId: base.data.base.id, name: "委派主字段表", icon: "P" })
    },
    cookie
  )
  const delegatedPrimaryField = delegatedPrimaryTable.data.table.fields.find((field) => field.isPrimary) ?? delegatedPrimaryTable.data.table.fields[0]
  if (!delegatedPrimaryField) throw new Error("Delegated primary rename smoke table did not create primary field")
  await request(
    `/api/tables/${delegatedPrimaryTable.data.table.id}/access`,
    {
      method: "PATCH",
      body: JSON.stringify({ visibility: "private" })
    },
    cookie
  )
  await request(
    `/api/tables/${delegatedPrimaryTable.data.table.id}/members`,
    {
      method: "POST",
      body: JSON.stringify({ email: `smoke-editor-${suffix}@example.com`, role: "editor" })
    },
    cookie
  )
  await request(
    `/api/fields/${delegatedPrimaryField.id}`,
    {
      method: "PATCH",
      body: JSON.stringify({ manageRoles: ["editor", "manager"] })
    },
    cookie
  )
  const editorPrimaryRenamePatch = await request<{ field: { id: string; name: string; isPrimary: boolean } }>(
    `/api/fields/${delegatedPrimaryField.id}`,
    {
      method: "PATCH",
      body: JSON.stringify({ name: "主字段（委派改名）" })
    },
    editorRegistered.cookie
  )
  if (!editorPrimaryRenamePatch.data.field.isPrimary || editorPrimaryRenamePatch.data.field.name !== "主字段（委派改名）") {
    throw new Error("Delegated field manager could not rename primary field")
  }
  const delegatedPrimaryLinkField = await request<{ field: { id: string } }>(
    `/api/tables/${delegatedPrimaryTable.data.table.id}/fields`,
    {
      method: "POST",
      body: JSON.stringify({ name: "委派关联", type: "linkRecord", config: { linkedTableId: delegatedPrimaryTable.data.table.id } })
    },
    cookie
  )
  await request(
    `/api/tables/${delegatedPrimaryTable.data.table.id}/fields`,
    {
      method: "POST",
      body: JSON.stringify({
        name: "委派主字段查找",
        type: "lookup",
        config: { relationFieldId: delegatedPrimaryLinkField.data.field.id, lookupFieldId: delegatedPrimaryField.id }
      })
    },
    cookie
  )
  await expectRequestFailure(
    `/api/fields/${delegatedPrimaryField.id}`,
    { method: "PATCH", body: JSON.stringify({ name: "主字段依赖改名应拒绝" }) },
    editorRegistered.cookie,
    400,
    "BAD_REQUEST"
  )
  const delegatedSelectField = await request<{
    field: { id: string; config: { options?: Array<{ id: string; label: string; color?: string }> } }
  }>(
    `/api/tables/${delegatedPrimaryTable.data.table.id}/fields`,
    {
      method: "POST",
      body: JSON.stringify({
        name: "委派选项字段",
        type: "singleSelect",
        config: {
          options: [
            { id: "todo", label: "待处理", color: "gray" },
            { id: "doing", label: "处理中", color: "sky" }
          ]
        },
        readRoles: ["editor", "manager"],
        updateRoles: ["editor", "manager"],
        manageRoles: ["editor", "manager"]
      })
    },
    cookie
  )
  const delegatedSelectOptionsBefore = delegatedSelectField.data.field.config.options ?? []
  const editorSelectOptionsPatch = await request<{
    field: { id: string; config: { options?: Array<{ id: string; label: string; color?: string }> } }
  }>(
    `/api/fields/${delegatedSelectField.data.field.id}`,
    {
      method: "PATCH",
      body: JSON.stringify({
        config: {
          options: [
            { id: "todo", label: "待处理", color: "gray" },
            { id: "doing", label: "处理中", color: "sky" },
            { id: "done", label: "已完成", color: "moss" }
          ]
        }
      })
    },
    editorRegistered.cookie
  )
  if (!editorSelectOptionsPatch.data.field.config.options?.some((option) => option.id === "done" && option.label === "已完成")) {
    throw new Error("Delegated field manager could not update select options")
  }
  const delegatedSelectPermissionOverview = await request<{
    preview: {
      tables: Array<{
        id: string
        fields: { items: Array<{ id: string; config?: { options?: Array<{ id: string; label: string }> } }> }
      }>
    }
  }>(`/api/workspaces/${workspace.data.workspace.id}/permissions?userId=${editorRegistered.data.user.id}`, {}, cookie)
  const delegatedSelectPermissionTable = delegatedSelectPermissionOverview.data.preview.tables.find((item) => item.id === delegatedPrimaryTable.data.table.id)
  const delegatedSelectPermissionField = delegatedSelectPermissionTable?.fields.items.find((field) => field.id === delegatedSelectField.data.field.id)
  if (!delegatedSelectPermissionField?.config?.options?.some((option) => option.id === "done" && option.label === "已完成")) {
    throw new Error("Permission center overview did not expose delegated select options")
  }
  await expectRequestFailure(
    `/api/fields/${delegatedSelectField.data.field.id}`,
    { method: "PATCH", body: JSON.stringify({ config: { options: editorSelectOptionsPatch.data.field.config.options, formulaExpression: "1 + 1" } }) },
    editorRegistered.cookie,
    403,
    "FORBIDDEN"
  )
  const delegatedSelectAudit = await request<{
    items: Array<{ id: string; action: string; payload: Record<string, unknown> }>
  }>(
    `/api/workspaces/${workspace.data.workspace.id}/permissions/audit?action=field.updated&resourceType=field&resourceId=${delegatedSelectField.data.field.id}`,
    {},
    cookie
  )
  const delegatedSelectAuditItem = delegatedSelectAudit.data.items.find((activity) => activity.action === "field.updated" && activity.payload.config)
  const delegatedSelectAuditBeforeConfig = objectValue(objectValue(delegatedSelectAuditItem?.payload.before)?.config)
  const delegatedSelectAuditAfterConfig = objectValue(objectValue(delegatedSelectAuditItem?.payload.after)?.config)
  const delegatedSelectAuditBeforeOptions = Array.isArray(delegatedSelectAuditBeforeConfig?.options) ? delegatedSelectAuditBeforeConfig.options : []
  const delegatedSelectAuditAfterOptions = Array.isArray(delegatedSelectAuditAfterConfig?.options) ? delegatedSelectAuditAfterConfig.options : []
  if (
    !delegatedSelectAuditItem ||
    delegatedSelectAuditBeforeOptions.length !== delegatedSelectOptionsBefore.length ||
    !delegatedSelectAuditAfterOptions.some((option) => objectValue(option)?.id === "done")
  ) {
    throw new Error("Permission audit did not capture delegated select option config update")
  }
  await request(`/api/workspaces/${workspace.data.workspace.id}/permissions/audit/${delegatedSelectAuditItem.id}/rollback`, { method: "POST" }, cookie)
  const delegatedSelectTableAfterRollback = await request<{
    table: { fields: Array<{ id: string; config: { options?: Array<{ id: string; label: string; color?: string }> } }> }
  }>(`/api/tables/${delegatedPrimaryTable.data.table.id}`, {}, cookie)
  const rolledBackDelegatedSelectField = delegatedSelectTableAfterRollback.data.table.fields.find((field) => field.id === delegatedSelectField.data.field.id)
  if (!rolledBackDelegatedSelectField || rolledBackDelegatedSelectField.config.options?.some((option) => option.id === "done")) {
    throw new Error("Permission audit rollback did not restore delegated select options")
  }
  const fieldRequiredImpact = await request<{
    type: string
    delta: { requiredChanged?: boolean }
  }>(
    `/api/workspaces/${workspace.data.workspace.id}/permissions/impact`,
    {
      method: "POST",
      body: JSON.stringify({ type: "fieldAccess", field: { userId: editorRegistered.data.user.id, tableId: table.data.table.id, fieldId: readOnlyMatrixField.data.field.id, fieldAccess: { isRequired: true } } })
    },
    cookie
  )
  if (fieldRequiredImpact.data.type !== "fieldAccess" || !fieldRequiredImpact.data.delta.requiredChanged) {
    throw new Error("Field required impact preview did not detect required constraint change")
  }
  const editorRequiredPatch = await request<{ field: { id: string; isRequired: boolean } }>(
    `/api/fields/${readOnlyMatrixField.data.field.id}`,
    {
      method: "PATCH",
      body: JSON.stringify({ isRequired: true })
    },
    editorRegistered.cookie
  )
  if (!editorRequiredPatch.data.field.isRequired) {
    throw new Error("Delegated field manager could not update required constraint")
  }
  await expectRequestFailure(
    `/api/fields/${readOnlyMatrixField.data.field.id}`,
    { method: "PATCH", body: JSON.stringify({ config: { formulaExpression: "1 + 1" } }) },
    editorRegistered.cookie,
    403,
    "FORBIDDEN"
  )
  await expectRequestFailure(
    `/api/fields/${readOnlyMatrixField.data.field.id}`,
    { method: "DELETE" },
    editorRegistered.cookie,
    403,
    "FORBIDDEN"
  )
  const permissionAudit = await request<{
    actions: Array<{ value: string; label: string }>
    items: Array<{ id: string; action: string; resourceType?: string; resourceId?: string | null; before?: unknown; after?: unknown; payload: Record<string, unknown>; table?: { id: string } | null }>
  }>(
    `/api/workspaces/${workspace.data.workspace.id}/permissions/audit?action=field.updated&tableId=${table.data.table.id}&q=${encodeURIComponent("编辑受限字段")}`,
    {},
    cookie
  )
  const delegatedFieldAuditItem = permissionAudit.data.items.find(
    (activity) =>
      activity.action === "field.updated" &&
      activity.table?.id === table.data.table.id &&
      activity.payload.fieldId === readOnlyMatrixField.data.field.id &&
      activity.payload.name === "编辑受限字段（委派管理）"
  )
  if (
    !permissionAudit.data.actions.some((action) => action.value === "field.updated") ||
    !delegatedFieldAuditItem
  ) {
    throw new Error("Permission audit filter did not find delegated field structure update")
  }
  if (delegatedFieldAuditItem.resourceType !== "field" || delegatedFieldAuditItem.resourceId !== readOnlyMatrixField.data.field.id || !delegatedFieldAuditItem.before || !delegatedFieldAuditItem.after) {
    throw new Error("Permission audit did not expose independent audit resource metadata and snapshots")
  }
  if (
    !hasAuditChange(delegatedFieldAuditItem.payload, "name", "编辑受限字段", "编辑受限字段（委派管理）") ||
    !hasAuditChange(delegatedFieldAuditItem.payload, "sortOrder", readOnlyMatrixField.data.field.sortOrder, 8800)
  ) {
    throw new Error("Permission audit did not capture delegated field structure before/after")
  }
  const permissionAuditByResource = await request<{
    resourceTypes: Array<{ value: string; label: string }>
    items: Array<{ action: string; resourceType?: string; resourceId?: string | null; payload: Record<string, unknown> }>
  }>(
    `/api/workspaces/${workspace.data.workspace.id}/permissions/audit?resourceType=field&resourceId=${readOnlyMatrixField.data.field.id}`,
    {},
    cookie
  )
  if (
    !permissionAuditByResource.data.resourceTypes.some((resourceType) => resourceType.value === "field" && resourceType.label === "字段") ||
    !permissionAuditByResource.data.items.length ||
    !permissionAuditByResource.data.items.every((activity) => activity.resourceType === "field" && activity.resourceId === readOnlyMatrixField.data.field.id)
  ) {
    throw new Error("Permission audit resource type/id filters did not isolate field audit records")
  }
  if (!permissionAuditByResource.data.items.some((activity) => activity.action === "field.updated" && activity.payload.isRequired === true && hasAuditChange(activity.payload, "isRequired", false, true))) {
    throw new Error("Permission audit did not capture delegated field required update")
  }
  const permissionAuditCsv = await requestText(
    `/api/workspaces/${workspace.data.workspace.id}/permissions/audit?format=csv&action=field.updated&resourceType=field&resourceId=${readOnlyMatrixField.data.field.id}`,
    {},
    cookie
  )
  if (
    !permissionAuditCsv.headers.get("content-type")?.includes("text/csv") ||
    !permissionAuditCsv.text.includes("field.updated") ||
    !permissionAuditCsv.text.includes("resourceType") ||
    !permissionAuditCsv.text.includes(readOnlyMatrixField.data.field.id) ||
    !permissionAuditCsv.text.includes("编辑受限字段")
  ) {
    throw new Error("Permission audit CSV export did not include field update audit")
  }
  const editorRequiredReset = await request<{ field: { id: string; isRequired: boolean } }>(
    `/api/fields/${readOnlyMatrixField.data.field.id}`,
    {
      method: "PATCH",
      body: JSON.stringify({ isRequired: false })
    },
    editorRegistered.cookie
  )
  if (editorRequiredReset.data.field.isRequired) {
    throw new Error("Delegated field manager could not reset required constraint")
  }
  const auditRetention = await request<{
    retention: { retentionDays: number; minRetentionDays: number; maxRetentionDays: number; totalCount: number; expiredCount: number; retainedCount: number; cutoff: string }
  }>(`/api/workspaces/${workspace.data.workspace.id}/permissions/audit/retention`, {}, cookie)
  if (
    auditRetention.data.retention.retentionDays < auditRetention.data.retention.minRetentionDays ||
    auditRetention.data.retention.retentionDays > auditRetention.data.retention.maxRetentionDays ||
    auditRetention.data.retention.totalCount < auditRetention.data.retention.retainedCount ||
    !auditRetention.data.retention.cutoff
  ) {
    throw new Error("Permission audit retention summary was invalid")
  }
  await expectRequestFailure(`/api/workspaces/${workspace.data.workspace.id}/permissions/audit/retention`, {}, viewerRegistered.cookie, 403, "FORBIDDEN")
  const auditRetentionDryRun = await request<{ dryRun: boolean; deletedCount: number; retention: { expiredCount: number } }>(
    `/api/workspaces/${workspace.data.workspace.id}/permissions/audit/retention`,
    { method: "POST", body: JSON.stringify({ retentionDays: 30, confirm: false }) },
    cookie
  )
  if (!auditRetentionDryRun.data.dryRun || auditRetentionDryRun.data.deletedCount !== 0) {
    throw new Error("Permission audit retention dry-run should not delete records")
  }
  const auditRetentionPrune = await request<{ dryRun: boolean; deletedCount: number; retention: { totalCount: number } }>(
    `/api/workspaces/${workspace.data.workspace.id}/permissions/audit/retention`,
    { method: "POST", body: JSON.stringify({ retentionDays: 30, confirm: true }) },
    cookie
  )
  if (auditRetentionPrune.data.dryRun || auditRetentionPrune.data.deletedCount < 0 || auditRetentionPrune.data.retention.totalCount < 1) {
    throw new Error("Permission audit retention prune result was invalid")
  }
  const auditRetentionActivity = await request<{ items: Array<{ action: string; resourceType?: string; payload: Record<string, unknown> }> }>(
    `/api/workspaces/${workspace.data.workspace.id}/permissions/audit?action=audit.retention.pruned&resourceType=audit`,
    {},
    cookie
  )
  if (!auditRetentionActivity.data.items.some((activity) => activity.action === "audit.retention.pruned" && activity.resourceType === "audit" && activity.payload.retentionDays === 30)) {
    throw new Error("Permission audit retention prune was not audited")
  }
  await request(`/api/workspaces/${workspace.data.workspace.id}/permissions/audit/${delegatedFieldAuditItem.id}/rollback`, { method: "POST" }, cookie)
  const tableAfterFieldStructureRollback = await request<{ table: { fields: Array<{ id: string; name: string; sortOrder: number }> } }>(
    `/api/tables/${table.data.table.id}`,
    {},
    cookie
  )
  const rolledBackDelegatedField = tableAfterFieldStructureRollback.data.table.fields.find((field) => field.id === readOnlyMatrixField.data.field.id)
  if (!rolledBackDelegatedField || rolledBackDelegatedField.name !== "编辑受限字段" || rolledBackDelegatedField.sortOrder !== readOnlyMatrixField.data.field.sortOrder) {
    throw new Error("Permission audit rollback did not restore delegated field structure settings")
  }
  await expectRequestFailure(`/api/workspaces/${workspace.data.workspace.id}/permissions/audit`, {}, viewerRegistered.cookie, 403, "FORBIDDEN")
  await request(`/api/fields/${secretField.data.field.id}`, { method: "PATCH", body: JSON.stringify({ visibility: "private" }) }, cookie)
  const workspaceRoleImpact = await request<{
    before: {
      workspaceRole: string
      workspaceActions: string[]
      tables: { visible: number; total: number }
      fields: { visible: number; editable: number; manageable: number; total: number }
      records: { visible: number; total: number }
    }
    after: {
      workspaceRole: string
      workspaceActions: string[]
      tables: { visible: number; total: number }
      fields: { visible: number; editable: number; manageable: number; total: number }
      records: { visible: number; total: number }
    }
    delta: {
      workspaceActionsAdded: string[]
      workspaceActionsRemoved: string[]
      tablesVisible: number
      fieldsEditable: number
      fieldsManageable: number
      recordsVisible: number
    }
  }>(
    `/api/workspaces/${workspace.data.workspace.id}/permissions/impact`,
    {
      method: "POST",
      body: JSON.stringify({ type: "workspaceRoleChange", workspaceRole: { userId: viewerRegistered.data.user.id, role: "editor" } })
    },
    cookie
  )
  if (
    workspaceRoleImpact.data.before.workspaceRole !== "viewer" ||
    workspaceRoleImpact.data.after.workspaceRole !== "editor" ||
    !workspaceRoleImpact.data.delta.workspaceActionsAdded.includes("create") ||
    !workspaceRoleImpact.data.delta.workspaceActionsAdded.includes("update") ||
    workspaceRoleImpact.data.delta.workspaceActionsRemoved.length !== 0 ||
    workspaceRoleImpact.data.after.fields.editable < workspaceRoleImpact.data.before.fields.editable ||
    workspaceRoleImpact.data.after.fields.manageable < workspaceRoleImpact.data.before.fields.manageable ||
    typeof workspaceRoleImpact.data.delta.fieldsManageable !== "number"
  ) {
    throw new Error("Workspace role change impact preview did not summarize role escalation")
  }
  await request(
    `/api/workspaces/${workspace.data.workspace.id}/members`,
    {
      method: "POST",
      body: JSON.stringify({ email: `smoke-viewer-${suffix}@example.com`, role: "editor" })
    },
    cookie
  )
  const editedWorkspacePermissionOverview = await request<{
    audit: Array<{ action: string; payload: Record<string, unknown> }>
    preview: { workspaceRole: string; workspaceActions: string[] }
  }>(`/api/workspaces/${workspace.data.workspace.id}/permissions?userId=${viewerRegistered.data.user.id}`, {}, cookie)
  if (
    editedWorkspacePermissionOverview.data.preview.workspaceRole !== "editor" ||
    !editedWorkspacePermissionOverview.data.preview.workspaceActions.includes("update") ||
    editedWorkspacePermissionOverview.data.preview.workspaceActions.includes("manage")
  ) {
    throw new Error("Permission center did not reflect workspace role edit")
  }
  if (!editedWorkspacePermissionOverview.data.audit.some((activity) => activity.action === "member.upserted" && activity.payload.email === `smoke-viewer-${suffix}@example.com` && activity.payload.role === "editor" && hasAuditChange(activity.payload, "role", "viewer", "editor"))) {
    throw new Error("Permission center audit missed workspace role edit")
  }
  await request(
    `/api/workspaces/${workspace.data.workspace.id}/members`,
    {
      method: "POST",
      body: JSON.stringify({ email: `smoke-viewer-${suffix}@example.com`, role: "viewer" })
    },
    cookie
  )
  const tableMemberImpact = await request<{
    before: { actions: string[]; fields: { editable?: number; total: number }; records: { visible: number; total: number } }
    after: { actions: string[]; fields: { editable?: number; total: number }; records: { visible: number; total: number } }
    delta: { actionsAdded: string[]; fields: number; editableFields?: number; records: number }
  }>(
    `/api/workspaces/${workspace.data.workspace.id}/permissions/impact`,
    {
      method: "POST",
      body: JSON.stringify({
        type: "tableMember",
        tableMember: { userId: viewerRegistered.data.user.id, tableId: table.data.table.id, role: "editor" }
      })
    },
    cookie
  )
  if (
    !tableMemberImpact.data.delta.actionsAdded.includes("update") ||
    !tableMemberImpact.data.delta.actionsAdded.includes("create") ||
    (tableMemberImpact.data.after.fields.editable ?? 0) < (tableMemberImpact.data.before.fields.editable ?? 0) ||
    tableMemberImpact.data.after.records.total !== tableMemberImpact.data.before.records.total
  ) {
    throw new Error("Table member role impact preview did not summarize role escalation")
  }
  await request(
    `/api/tables/${table.data.table.id}/members`,
    {
      method: "POST",
      body: JSON.stringify({ email: `smoke-editor-${suffix}@example.com`, role: "editor" })
    },
    cookie
  )
  await expectRequestFailure(
    `/api/records/${createdRecord.data.record.id}`,
    { method: "PATCH", body: JSON.stringify({ values: { [secretField.data.field.id]: 321 } }) },
    editorRegistered.cookie,
    400,
    "BAD_REQUEST"
  )
  const recordFilterRule = {
    operator: "and",
    conditions: [
      { fieldId: primary.id, operator: "equals", value: "Smoke Record" },
      { fieldId: quantityField.data.field.id, operator: "greaterThan", value: 1 }
    ]
  }
  const recordFilterImpact = await request<{
    before: { records: { visible: number; total: number } }
    after: { records: { visible: number; total: number } }
    delta: { records: number }
  }>(
    `/api/workspaces/${workspace.data.workspace.id}/permissions/impact`,
    {
      method: "POST",
      body: JSON.stringify({
        type: "tableAccess",
        table: {
          userId: viewerRegistered.data.user.id,
          tableId: table.data.table.id,
          tableAccess: { recordScope: "filter", recordOwnerFieldId: null, recordRule: recordFilterRule }
        }
      })
    },
    cookie
  )
  if (recordFilterImpact.data.after.records.visible > recordFilterImpact.data.before.records.visible || recordFilterImpact.data.after.records.total !== recordFilterImpact.data.before.records.total) {
    throw new Error("Permission impact preview did not calculate record filter impact")
  }
  const recordFilterAccess = await request<{ table: { recordScope: string; recordRule: { conditions?: Array<{ fieldId: string; operator: string; value?: unknown }> } } }>(
    `/api/tables/${table.data.table.id}/access`,
    {
      method: "PATCH",
      body: JSON.stringify({ recordScope: "filter", recordOwnerFieldId: null, recordRule: recordFilterRule })
    },
    cookie
  )
  if (recordFilterAccess.data.table.recordScope !== "filter" || recordFilterAccess.data.table.recordRule.conditions?.length !== 2 || recordFilterAccess.data.table.recordRule.conditions[1]?.fieldId !== quantityField.data.field.id) {
    throw new Error("Record filter rule access update failed")
  }
  const viewerFilteredRecords = await request<{ items: Array<{ id: string; values: Record<string, unknown> }> }>(
    `/api/tables/${table.data.table.id}/records`,
    {},
    viewerRegistered.cookie
  )
  if (!viewerFilteredRecords.data.items.some((record) => record.id === createdRecord.data.record.id)) {
    throw new Error("Record filter rule hid matching record")
  }
  if (viewerFilteredRecords.data.items.some((record) => record.values[primary.id] !== "Smoke Record" || Number(record.values[quantityField.data.field.id] ?? 0) <= 1)) {
    throw new Error("Record filter rule leaked non-matching records")
  }
  const recordFilterPermissionOverview = await request<{
    audit: Array<{ action: string; payload: Record<string, unknown> }>
    preview: { tables: Array<{ id: string; recordScope: string; recordRule?: { operator?: string; conditions?: Array<{ fieldId: string }> }; records: { visible: number } }> }
  }>(`/api/workspaces/${workspace.data.workspace.id}/permissions?userId=${viewerRegistered.data.user.id}`, {}, cookie)
  const recordFilterPermissionTable = recordFilterPermissionOverview.data.preview.tables.find((item) => item.id === table.data.table.id)
  if (recordFilterPermissionTable?.recordScope !== "filter" || recordFilterPermissionTable.recordRule?.operator !== "and" || recordFilterPermissionTable.recordRule?.conditions?.length !== 2 || recordFilterPermissionTable.records.visible < 1) {
    throw new Error("Permission center did not reflect record filter rule")
  }
  if (!recordFilterPermissionOverview.data.audit.some((activity) => activity.action === "table.access.updated" && activity.payload.recordScope === "filter" && activity.payload.recordRule && hasAuditChange(activity.payload, "recordScope", "workspace", "filter"))) {
    throw new Error("Permission center audit missed record filter rule edit")
  }
  const nestedRecordFilterRule = {
    operator: "and",
    conditions: [
      { fieldId: primary.id, operator: "equals", value: "Smoke Record" },
      {
        operator: "or",
        conditions: [
          { fieldId: quantityField.data.field.id, operator: "greaterThan", value: 2 },
          { fieldId: quantityField.data.field.id, operator: "lessThan", value: 0 }
        ]
      }
    ]
  }
  const nestedRecordFilterImpact = await request<{
    after: { records: { visible: number; total: number } }
  }>(
    `/api/workspaces/${workspace.data.workspace.id}/permissions/impact`,
    {
      method: "POST",
      body: JSON.stringify({
        type: "tableAccess",
        table: {
          userId: viewerRegistered.data.user.id,
          tableId: table.data.table.id,
          tableAccess: { recordScope: "filter", recordOwnerFieldId: null, recordRule: nestedRecordFilterRule }
        }
      })
    },
    cookie
  )
  if (nestedRecordFilterImpact.data.after.records.visible < 1 || nestedRecordFilterImpact.data.after.records.total < nestedRecordFilterImpact.data.after.records.visible) {
    throw new Error("Permission impact preview did not calculate nested record filter impact")
  }
  const nestedRecordFilterAccess = await request<{ table: { recordScope: string; recordRule: { operator?: string; conditions?: Array<{ fieldId?: string; conditions?: unknown[] }> } } }>(
    `/api/tables/${table.data.table.id}/access`,
    {
      method: "PATCH",
      body: JSON.stringify({ recordScope: "filter", recordOwnerFieldId: null, recordRule: nestedRecordFilterRule })
    },
    cookie
  )
  if (
    nestedRecordFilterAccess.data.table.recordScope !== "filter" ||
    nestedRecordFilterAccess.data.table.recordRule.operator !== "and" ||
    !nestedRecordFilterAccess.data.table.recordRule.conditions?.some((condition) => Array.isArray(condition.conditions))
  ) {
    throw new Error("Nested record filter rule access update failed")
  }
  const viewerNestedFilteredRecords = await request<{ items: Array<{ id: string; values: Record<string, unknown> }> }>(
    `/api/tables/${table.data.table.id}/records`,
    {},
    viewerRegistered.cookie
  )
  if (!viewerNestedFilteredRecords.data.items.some((record) => record.id === createdRecord.data.record.id)) {
    throw new Error("Nested record filter rule hid matching record")
  }
  if (viewerNestedFilteredRecords.data.items.some((record) => record.values[primary.id] !== "Smoke Record" || Number(record.values[quantityField.data.field.id] ?? 0) <= 2)) {
    throw new Error("Nested record filter rule leaked non-matching records")
  }
  const nestedRecordFilterPermissionOverview = await request<{
    audit: Array<{ action: string; payload: Record<string, unknown> }>
    preview: { tables: Array<{ id: string; recordRuleLabel: string; recordRule?: { conditions?: unknown[] }; records: { visible: number } }> }
  }>(`/api/workspaces/${workspace.data.workspace.id}/permissions?userId=${viewerRegistered.data.user.id}`, {}, cookie)
  const nestedRecordFilterPermissionTable = nestedRecordFilterPermissionOverview.data.preview.tables.find((item) => item.id === table.data.table.id)
  if (!nestedRecordFilterPermissionTable?.recordRuleLabel.includes("嵌套") || nestedRecordFilterPermissionTable.records.visible < 1) {
    throw new Error("Permission center did not summarize nested record filter rule")
  }
  if (
    !nestedRecordFilterPermissionOverview.data.audit.some(
      (activity) =>
        activity.action === "table.access.updated" &&
        activity.payload.recordRule &&
        JSON.stringify(activity.payload.recordRule).includes("\"operator\":\"or\"")
    )
  ) {
    throw new Error("Permission center audit missed nested record filter rule edit")
  }
  const ownerField = await request<{ field: { id: string; type: string } }>(
    `/api/tables/${table.data.table.id}/fields`,
    {
      method: "POST",
      body: JSON.stringify({ name: "记录负责人", type: "user" })
    },
    cookie
  )
  if (ownerField.data.field.type !== "user") throw new Error("Record owner field smoke failed")
  await request(
    `/api/records/${createdRecord.data.record.id}`,
    {
      method: "PATCH",
      body: JSON.stringify({ values: { [ownerField.data.field.id]: [editorRegistered.data.user.id] } })
    },
    cookie
  )
  const recordScopeAccess = await request<{ table: { recordScope: string; recordOwnerFieldId: string | null } }>(
    `/api/tables/${table.data.table.id}/access`,
    {
      method: "PATCH",
      body: JSON.stringify({
        visibility: "private",
        recordScope: "ownerField",
        recordOwnerFieldId: ownerField.data.field.id
      })
    },
    cookie
  )
  if (recordScopeAccess.data.table.recordScope !== "ownerField" || recordScopeAccess.data.table.recordOwnerFieldId !== ownerField.data.field.id) {
    throw new Error("Record owner scope access update failed")
  }
  const recordScopePermissionOverview = await request<{
    audit: Array<{ action: string; payload: Record<string, unknown> }>
    preview: {
      tables: Array<{
        id: string
        recordScope: string
        recordOwnerFieldId?: string | null
        fields: { userOptions: Array<{ id: string; name: string }> }
      }>
    }
  }>(`/api/workspaces/${workspace.data.workspace.id}/permissions?userId=${viewerRegistered.data.user.id}`, {}, cookie)
  const recordScopePermissionTable = recordScopePermissionOverview.data.preview.tables.find((item) => item.id === table.data.table.id)
  if (
    recordScopePermissionTable?.recordScope !== "ownerField" ||
    recordScopePermissionTable.recordOwnerFieldId !== ownerField.data.field.id ||
    !recordScopePermissionTable.fields.userOptions.some((field) => field.id === ownerField.data.field.id)
  ) {
    throw new Error("Permission center did not reflect record owner scope matrix")
  }
  if (!recordScopePermissionOverview.data.audit.some((activity) => activity.action === "table.access.updated" && activity.payload.recordScope === "ownerField" && activity.payload.recordOwnerFieldId === ownerField.data.field.id)) {
    throw new Error("Permission center audit missed record scope edit")
  }
  const managerOnlyRecord = await request<{ record: { id: string } }>(
    `/api/tables/${table.data.table.id}/records`,
    {
      method: "POST",
      body: JSON.stringify({ values: { [primary.id]: "Manager Only Record" } })
    },
    cookie
  )
  const editorScopedRecords = await request<{ items: Array<{ id: string; values: Record<string, unknown> }> }>(
    `/api/tables/${table.data.table.id}/records`,
    {},
    editorRegistered.cookie
  )
  if (!editorScopedRecords.data.items.some((record) => record.id === createdRecord.data.record.id)) {
    throw new Error("Record owner scope hid assigned record from editor")
  }
  if (editorScopedRecords.data.items.some((record) => record.id === managerOnlyRecord.data.record.id)) {
    throw new Error("Record owner scope leaked unassigned record to editor")
  }
  const viewerScopedRecords = await request<{ items: Array<{ id: string }> }>(
    `/api/tables/${table.data.table.id}/records`,
    {},
    viewerRegistered.cookie
  )
  if (viewerScopedRecords.data.items.some((record) => record.id === createdRecord.data.record.id || record.id === managerOnlyRecord.data.record.id)) {
    throw new Error("Record owner scope leaked records to viewer")
  }
  await expectRequestFailure(
    `/api/records/${createdRecord.data.record.id}`,
    { method: "PATCH", body: JSON.stringify({ values: { [ownerField.data.field.id]: [viewerRegistered.data.user.id] } }) },
    editorRegistered.cookie,
    403,
    "FORBIDDEN"
  )
  const viewerDashboardWithScope = await request<{ totals: { tableCount: number; recordCount: number } }>(
    `/api/apps/${app.data.app.id}/dashboard?limit=4`,
    {},
    viewerRegistered.cookie
  )
  if (viewerDashboardWithScope.data.totals.tableCount !== 1 || viewerDashboardWithScope.data.totals.recordCount !== 0) {
    throw new Error("App dashboard leaked owner-scoped records")
  }
  const viewerScopedActivities = await request<{ items: Array<{ recordId?: string | null }> }>(
    `/api/tables/${table.data.table.id}/activities?pageSize=100`,
    {},
    viewerRegistered.cookie
  )
  if (viewerScopedActivities.data.items.some((activity) => activity.recordId === createdRecord.data.record.id || activity.recordId === managerOnlyRecord.data.record.id)) {
    throw new Error("Activity log leaked owner-scoped record activity")
  }
  const recordRoleRules = {
    viewer: { recordScope: "workspace" },
    editor: { recordScope: "ownerField", recordOwnerFieldId: ownerField.data.field.id }
  }
  const recordRoleImpact = await request<{
    before: { records: { visible: number; total: number } }
    after: { records: { visible: number; total: number } }
  }>(
    `/api/workspaces/${workspace.data.workspace.id}/permissions/impact`,
    {
      method: "POST",
      body: JSON.stringify({
        type: "tableAccess",
        table: {
          userId: viewerRegistered.data.user.id,
          tableId: table.data.table.id,
          tableAccess: { recordRoleRules }
        }
      })
    },
    cookie
  )
  if (recordRoleImpact.data.after.records.visible <= recordRoleImpact.data.before.records.visible || recordRoleImpact.data.after.records.total !== recordRoleImpact.data.before.records.total) {
    throw new Error("Permission impact preview did not calculate record role rule impact")
  }
  const recordRoleAccess = await request<{ table: { recordRoleRules: Record<string, { recordScope: string; recordOwnerFieldId?: string | null }> } }>(
    `/api/tables/${table.data.table.id}/access`,
    {
      method: "PATCH",
      body: JSON.stringify({ recordRoleRules })
    },
    cookie
  )
  if (recordRoleAccess.data.table.recordRoleRules.viewer?.recordScope !== "workspace" || recordRoleAccess.data.table.recordRoleRules.editor?.recordOwnerFieldId !== ownerField.data.field.id) {
    throw new Error("Record role rules access update failed")
  }
  const viewerRoleScopedRecords = await request<{ items: Array<{ id: string }> }>(
    `/api/tables/${table.data.table.id}/records`,
    {},
    viewerRegistered.cookie
  )
  if (!viewerRoleScopedRecords.data.items.some((record) => record.id === managerOnlyRecord.data.record.id)) {
    throw new Error("Record role rule did not allow viewer to see all records")
  }
  const editorRoleScopedRecords = await request<{ items: Array<{ id: string }> }>(
    `/api/tables/${table.data.table.id}/records`,
    {},
    editorRegistered.cookie
  )
  if (editorRoleScopedRecords.data.items.some((record) => record.id === managerOnlyRecord.data.record.id)) {
    throw new Error("Record role rule leaked unassigned record to editor")
  }
  const recordRolePermissionOverview = await request<{
    audit: Array<{ id: string; action: string; payload: Record<string, unknown> }>
    preview: {
      tables: Array<{
        id: string
        recordRuleLabel: string
        recordRoleRules?: Record<string, { recordScope: string }>
        recordRoleRuleLabels?: Record<string, string>
      }>
    }
  }>(`/api/workspaces/${workspace.data.workspace.id}/permissions?userId=${viewerRegistered.data.user.id}`, {}, cookie)
  const recordRolePermissionTable = recordRolePermissionOverview.data.preview.tables.find((item) => item.id === table.data.table.id)
  if (recordRolePermissionTable?.recordRoleRules?.viewer?.recordScope !== "workspace" || recordRolePermissionTable.recordRuleLabel !== "全部记录" || recordRolePermissionTable.recordRoleRuleLabels?.viewer !== "全部记录") {
    throw new Error("Permission center did not reflect record role rules")
  }
  const recordRoleAuditActivity = recordRolePermissionOverview.data.audit.find((activity) => {
    const rules = activity.payload.recordRoleRules as Record<string, { recordScope?: string; recordOwnerFieldId?: string | null }> | undefined
    return activity.action === "table.access.updated" && rules?.viewer?.recordScope === "workspace" && rules.editor?.recordOwnerFieldId === ownerField.data.field.id
  })
  if (!recordRoleAuditActivity) {
    throw new Error("Permission center audit missed record role rules edit")
  }
  await expectRequestFailure(
    `/api/workspaces/${workspace.data.workspace.id}/permissions/audit/${recordRoleAuditActivity.id}/rollback`,
    { method: "POST" },
    viewerRegistered.cookie,
    403,
    "FORBIDDEN"
  )
  await request(
    `/api/workspaces/${workspace.data.workspace.id}/permissions/audit/${recordRoleAuditActivity.id}/rollback`,
    { method: "POST" },
    cookie
  )
  const viewerRecordsAfterRollback = await request<{ items: Array<{ id: string }> }>(
    `/api/tables/${table.data.table.id}/records`,
    {},
    viewerRegistered.cookie
  )
  if (viewerRecordsAfterRollback.data.items.some((record) => record.id === managerOnlyRecord.data.record.id)) {
    throw new Error("Permission audit rollback did not restore viewer record scope")
  }
  await expectRequestFailure(
    `/api/tables/${table.data.table.id}/records`,
    { method: "POST", body: JSON.stringify({ values: { [primary.id]: "Viewer should not write" } }) },
    viewerRegistered.cookie,
    403,
    "FORBIDDEN"
  )
  await expectRequestFailure(
    `/api/tables/${table.data.table.id}/automations`,
    { method: "POST", body: JSON.stringify({ name: "Viewer automation", actions: [{ type: "addComment", body: "blocked" }] }) },
    viewerRegistered.cookie,
    403,
    "FORBIDDEN"
  )
  await expectRequestFailure(
    `/api/records/${createdRecord.data.record.id}/approval`,
    { method: "POST", body: JSON.stringify({ action: "reopen" }) },
    viewerRegistered.cookie,
    403,
    "FORBIDDEN"
  )
  await expectRequestFailure(
    `/api/views/${formView.id}/form-share`,
    { method: "POST", body: JSON.stringify({ title: "Editor should not share" }) },
    editorRegistered.cookie,
    403,
    "FORBIDDEN"
  )
  await request(
    `/api/tables/${table.data.table.id}/access`,
    {
      method: "PATCH",
      body: JSON.stringify({ sharePolicy: "disabled" })
    },
    cookie
  )
  await expectRequestFailure(
    `/api/views/${formView.id}/form-share`,
    { method: "POST", body: JSON.stringify({ title: "Disabled share should block owner" }) },
    cookie,
    403,
    "FORBIDDEN"
  )
  await request(
    `/api/tables/${table.data.table.id}/access`,
    {
      method: "PATCH",
      body: JSON.stringify({ sharePolicy: "managers" })
    },
    cookie
  )
  await expectRequestFailure(
    `/api/app-pages/${appPageId}/blocks`,
    { method: "POST", body: JSON.stringify({ type: "text", title: "Viewer block", config: { body: "blocked" } }) },
    viewerRegistered.cookie,
    403,
    "FORBIDDEN"
  )

  await request(
    `/api/records/${createdRecord.data.record.id}/comments`,
    {
      method: "POST",
      body: JSON.stringify({ body: "Smoke comment" })
    },
    cookie
  )

  const comments = await request<{ comments: Array<{ body: string }> }>(
    `/api/records/${createdRecord.data.record.id}/comments`,
    {},
    cookie
  )
  if (!comments.data.comments.some((comment) => comment.body === "Smoke comment")) throw new Error("Record comment smoke failed")
  if (!comments.data.comments.some((comment) => comment.body === "Auto comment for Smoke Record")) throw new Error("Automation comment smoke failed")

  const formShare = await request<{ share: { token: string } }>(
    `/api/views/${formView.id}/form-share`,
    {
      method: "POST",
      body: JSON.stringify({ title: "Smoke Public Form", submitLabel: "Send" })
    },
    cookie
  )
  const formLinksBlock = await request<{ block: { id: string; type: string; config: { forms?: Array<{ href?: string; visibility?: string; submitLabel?: string }>; limit?: number; width?: string } } }>(
    `/api/app-pages/${appPageId}/blocks`,
    {
      method: "POST",
      body: JSON.stringify({ type: "formLinks", title: "Smoke Forms", config: { limit: 4, width: "half" } })
    },
    cookie
  )
  if (
    formLinksBlock.data.block.type !== "formLinks" ||
    formLinksBlock.data.block.config.limit !== 4 ||
    formLinksBlock.data.block.config.width !== "half" ||
    !formLinksBlock.data.block.config.forms?.some((form) => form.href === `/forms/${formShare.data.share.token}` && form.visibility === "public" && form.submitLabel === "Send")
  ) {
    throw new Error("App form links block smoke failed")
  }
  const publicForm = await request<{ fields: Array<{ id: string }>; share: { title: string } }>(`/api/public/forms/${formShare.data.share.token}`)
  if (publicForm.data.share.title !== "Smoke Public Form") throw new Error("Public form title not loaded")
  if (publicForm.data.fields.some((field) => field.id === secretField.data.field.id)) throw new Error("Private field leaked in public form")
  if (publicForm.data.fields.some((field) => field.id === roleMatrixField.data.field.id)) throw new Error("Field role matrix leaked in public form")
  await request<{ record: { id: string } }>(
    `/api/public/forms/${formShare.data.share.token}/submissions`,
    {
      method: "POST",
      body: JSON.stringify({ values: { [primary.id]: "Public Smoke Record" } })
    }
  )

  const imported = await request<{ result: { success: number; failed: number } }>(
    `/api/tables/${table.data.table.id}/imports`,
    {
      method: "POST",
      body: JSON.stringify({
        csv: "名称,状态,开始日期,截止日期,完成\n导入任务,进行中,2026-06-01,2026-06-15,TRUE",
        createMissingFields: true
      })
    },
    cookie
  )
  if (imported.data.result.success !== 1 || imported.data.result.failed !== 0) throw new Error("CSV import smoke failed")

  const batchCreated = await request<{ records: Array<{ id: string }>; count: number }>(
    `/api/tables/${table.data.table.id}/records/batch-create`,
    {
      method: "POST",
      body: JSON.stringify({
        records: [
          { values: { [primary.id]: "Batch Smoke A" } },
          { values: { [primary.id]: "Batch Smoke B" } }
        ]
      })
    },
    cookie
  )
  if (batchCreated.data.count !== 2) throw new Error("Batch create count mismatch")
  await request<{ records: Array<{ id: string }>; count: number }>(
    `/api/tables/${table.data.table.id}/records/batch-update`,
    {
      method: "PATCH",
      body: JSON.stringify({
        records: batchCreated.data.records.map((record, index) => ({
          id: record.id,
          values: { [primary.id]: `Batch Updated ${index + 1}` }
        }))
      })
    },
    cookie
  )
  await request(
    `/api/tables/${table.data.table.id}/records/batch-delete`,
    {
      method: "DELETE",
      body: JSON.stringify({ ids: [batchCreated.data.records[1].id] })
    },
    cookie
  )

  const records = await request<{ items: Array<{ values: Record<string, unknown> }>; total: number }>(
    `/api/tables/${table.data.table.id}/records?viewId=${table.data.table.views[0].id}`,
    {},
    cookie
  )
  const importedRecord = records.data.items.find((record) => record.values[primary.id] === "导入任务")
  const smokeRecord = records.data.items.find((record) => record.values[primary.id] === "Smoke Record")
  const publicRecord = records.data.items.find((record) => record.values[primary.id] === "Public Smoke Record")
  const batchRecord = records.data.items.find((record) => record.values[primary.id] === "Batch Updated 1")
  const deletedBatchRecord = records.data.items.find((record) => record.values[primary.id] === "Batch Updated 2")
  const forbiddenViewerRecord = records.data.items.find((record) => record.values[primary.id] === "Viewer should not write")
  if (!importedRecord) throw new Error("Imported record not found")
  if (!smokeRecord) throw new Error("Automation source record not found")
  if (!publicRecord) throw new Error("Public form submission record not found")
  if (!batchRecord) throw new Error("Batch-updated record not found")
  if (deletedBatchRecord) throw new Error("Batch-deleted record was still returned")
  if (forbiddenViewerRecord) throw new Error("Viewer write unexpectedly created a record")
  if (statusField && importedRecord.values[statusField.id] !== "doing") throw new Error("Imported status label was not mapped to option id")
  if (doneField && importedRecord.values[doneField.id] !== true) throw new Error("Imported checkbox text was not normalized")
  if (doneField && smokeRecord.values[doneField.id] !== true) throw new Error("Automation did not update the record")
  const linkedValue = smokeRecord.values[linkField.data.field.id]
  if (!Array.isArray(linkedValue) || linkedValue[0] !== createdRecord.data.record.id) {
    throw new Error("Link record value missing")
  }
  const lookupValue = smokeRecord.values[lookupField.data.field.id]
  if (!Array.isArray(lookupValue) || lookupValue[0] !== "Smoke Record") {
    throw new Error("Lookup field value missing")
  }
  if (smokeRecord.values[rollupField.data.field.id] !== 1) {
    throw new Error("Rollup field value missing")
  }
  if (smokeRecord.values[formulaField.data.field.id] !== 7.2) {
    throw new Error("Formula field value missing")
  }
  if (smokeRecord.values[approvalField.data.field.id] !== "approved") {
    throw new Error("Approval workflow value missing")
  }
  const recordOptions = await request<{ items: Array<{ id: string; label: string }>; total: number }>(
    `/api/tables/${table.data.table.id}/record-options?q=Smoke&limit=10`,
    {},
    cookie
  )
  if (!recordOptions.data.items.some((item) => item.id === createdRecord.data.record.id && item.label === "Smoke Record")) {
    throw new Error("Record option title resolution failed")
  }

  const automationRuns = await request<{ runs: Array<{ status: string }>; total: number }>(
    `/api/automations/${automation.data.rule.id}/runs`,
    {},
    cookie
  )
  if (!automationRuns.data.runs.some((run) => run.status === "success")) throw new Error("Automation run history missing success")

  const notifications = await request<{ items: Array<{ id: string; title: string; readAt?: string | null }>; total: number; unread: number }>(
    "/api/notifications?pageSize=20",
    {},
    cookie
  )
  const notification = notifications.data.items.find((item) => item.title === "Smoke notify Smoke Record")
  if (!notification) throw new Error("Automation notification not found")
  if (notifications.data.unread < 1) throw new Error("Unread notification count was not updated")
  await request(
    `/api/notifications/${notification.id}`,
    {
      method: "PATCH",
      body: JSON.stringify({ read: true })
    },
    cookie
  )

  const activities = await request<{ items: Array<{ action: string }>; total: number }>(
    `/api/tables/${table.data.table.id}/activities?pageSize=100`,
    {},
    cookie
  )
  const actions = new Set(activities.data.items.map((activity) => activity.action))
  if (!actions.has("record.created")) throw new Error("Activity log did not include record.created")
  if (!actions.has("comment.created")) throw new Error("Activity log did not include comment.created")
  if (!actions.has("automation.created")) throw new Error("Activity log did not include automation.created")
  if (!actions.has("automation.run.completed")) throw new Error("Activity log did not include automation.run.completed")
  if (!actions.has("form.submitted")) throw new Error("Activity log did not include form.submitted")
  if (!actions.has("record.batch.created")) throw new Error("Activity log did not include record.batch.created")
  if (!actions.has("record.batch.updated")) throw new Error("Activity log did not include record.batch.updated")
  if (!actions.has("record.batch.deleted")) throw new Error("Activity log did not include record.batch.deleted")
  if (!actions.has("import.csv.completed")) throw new Error("Activity log did not include import.csv.completed")
  if (!actions.has("approval.submitted")) throw new Error("Activity log did not include approval.submitted")
  if (!actions.has("approval.approved")) throw new Error("Activity log did not include approval.approved")

  console.log(
    JSON.stringify(
      {
        status: "ok",
        workspaceId: workspace.data.workspace.id,
        baseId: base.data.base.id,
        tableId: table.data.table.id,
        defaultViews: table.data.table.views.length,
        fieldLifecycle: "ok",
        relationField: "ok",
        relationOptions: "ok",
        lookupField: "ok",
        rollupField: "ok",
        formulaField: "ok",
        fieldDependencyGuard: "ok",
        approvalWorkflow: "ok",
        approvalInbox: "ok",
        appDashboard: "ok",
        appDashboardPolicy: "ok",
        appBlockEditor: "ok",
        appAccessControl: "ok",
        tableAccessControl: "ok",
        permissionCenter: "ok",
        permissionTemplate: "ok",
        fieldVisibility: "ok",
        viewVisibility: "ok",
        recordOwnerScope: "ok",
        recordDeleteImportExportDownloadCopyAutomationSharePolicy: "ok",
        apps: workspaceApps.data.apps.length + 1,
        records: records.data.total,
        comments: comments.data.comments.length,
        permissionChecks: 98,
        automationRuns: automationRuns.data.total,
        publicForm: formShare.data.share.token,
        staticAssetPages: staticAssetChecks.length,
        staticAssets: staticAssetChecks.reduce((sum, item) => sum + item.assets, 0),
        notifications: notifications.data.total,
        activities: activities.data.total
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
