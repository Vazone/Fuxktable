export interface User {
  id: string
  email: string
  name: string
  avatarUrl?: string | null
}

export interface Workspace {
  id: string
  name: string
  icon?: string | null
  members?: Array<{ id?: string; userId?: string; role: string; user?: User }>
  invitations?: WorkspaceInvitation[]
  bases?: Base[]
  apps?: BusinessApp[]
}

export interface WorkspaceInvitation {
  id: string
  workspaceId: string
  email: string
  role: string
  status: "pending" | "accepted" | "cancelled" | string
  expiresAt?: string | null
  createdAt: string
  invitedBy?: User
}

export interface SolutionTemplate {
  id: string
  category: "crm" | "oa" | "erp" | "collaboration"
  name: string
  shortName: string
  description: string
  icon: string
  color: string
  outcomes: string[]
  tableCount: number
}

export interface Base {
  id: string
  workspaceId: string
  name: string
  icon?: string | null
  color?: string | null
  sortOrder: number
  tables?: Table[]
}

export interface BusinessApp {
  id: string
  workspaceId: string
  baseId?: string | null
  name: string
  icon?: string | null
  color?: string | null
  description?: string | null
  visibility?: "workspace" | "private" | string
  dashboardPolicy?: "members" | "managers" | "disabled" | string
  pageCopyPolicy?: "managers" | "disabled" | string
  currentUserActions?: Array<"read" | "manage" | "copy" | "dashboard" | string>
  sortOrder: number
  base?: (Pick<Base, "id" | "name" | "icon"> & {
    tables?: Array<
      Pick<Table, "id" | "name" | "icon" | "sortOrder"> & {
        views?: Array<Pick<View, "id" | "name" | "type" | "visibility">>
      }
    >
  }) | null
  pages?: AppPage[]
  members?: AppMember[]
}

export interface AppMember {
  id: string
  appId: string
  userId: string
  role: "manager" | "editor" | "viewer" | string
  user?: User
}

export interface AppPage {
  id: string
  appId: string
  name: string
  icon?: string | null
  sortOrder: number
  blocks?: AppPageBlock[]
}

export interface AppPageBlock {
  id: string
  pageId: string
  type: "summary" | "tableList" | "quickLinks" | "dashboard" | "recordList" | "activity" | "workflowInbox" | "text" | string
  title?: string | null
  config: Record<string, unknown>
  sortOrder: number
}

export interface Table {
  id: string
  baseId: string
  name: string
  icon?: string | null
  description?: string | null
  visibility?: "workspace" | "private" | string
  recordScope?: "workspace" | "creator" | "ownerField" | string
  recordOwnerFieldId?: string | null
  recordRule?: NonNullable<ViewConfig["filters"]> | Record<string, unknown>
  recordRoleRules?: Record<string, unknown>
  importPolicy?: "members" | "managers" | "disabled" | string
  exportPolicy?: "members" | "managers" | "disabled" | string
  downloadPolicy?: "members" | "managers" | "disabled" | string
  deletePolicy?: "members" | "managers" | "disabled" | string
  copyPolicy?: "members" | "managers" | "disabled" | string
  automationPolicy?: "managers" | "disabled" | string
  sharePolicy?: "managers" | "disabled" | string
  sortOrder?: number
  base?: Base & { workspace?: Workspace }
  fields?: Field[]
  views?: View[]
  members?: TableMember[]
}

export interface TableMember {
  id: string
  tableId: string
  userId: string
  role: "manager" | "editor" | "viewer" | string
  user?: User
}

export interface SelectOption {
  id: string
  label: string
  color: string
}

export interface Field {
  id: string
  tableId: string
  name: string
  type: "text" | "longText" | "number" | "singleSelect" | "multiSelect" | "date" | "checkbox" | "user" | "attachment" | "linkRecord" | "lookup" | "rollup" | "formula"
  visibility?: "workspace" | "private" | string
  readRoles?: string[]
  updateRoles?: string[]
  manageRoles?: string[]
  rolePolicies?: Array<{ role: string; canRead: boolean; canUpdate?: boolean; canManage?: boolean }>
  config: {
    options?: SelectOption[]
    linkedTableId?: string
    relationMode?: "one" | "many"
    relationFieldId?: string
    lookupFieldId?: string
    rollupFieldId?: string
    rollupFunction?: "count" | "countValues" | "sum" | "avg" | "min" | "max"
    formulaExpression?: string
    [key: string]: unknown
  }
  isPrimary: boolean
  isRequired: boolean
  sortOrder: number
}

export interface ViewConfig {
  filters?: {
    operator?: "and" | "or"
    conditions?: Array<{ fieldId: string; operator: string; value?: unknown }>
  }
  sorts?: Array<{ fieldId: string; direction: "asc" | "desc" }>
  hiddenFieldIds?: string[]
  fieldOrder?: string[]
  fieldWidths?: Record<string, number>
  rowHeight?: "compact" | "medium" | "tall"
  kanban?: {
    groupFieldId?: string
    titleFieldId?: string
  }
  calendar?: {
    dateFieldId?: string
    titleFieldId?: string
  }
  form?: {
    description?: string
    submitLabel?: string
  }
  gantt?: {
    startFieldId?: string
    endFieldId?: string
    titleFieldId?: string
    groupFieldId?: string
  }
  dashboard?: {
    groupFieldId?: string
    metricFieldId?: string
    dateFieldId?: string
  }
}

export interface View {
  id: string
  tableId: string
  name: string
  type: string
  visibility?: "workspace" | "private" | string
  config: ViewConfig
}

export interface DataRecord {
  id: string
  tableId: string
  values: Record<string, unknown>
  version: number
  createdAt: string
  updatedAt: string
}

export interface RecordOption {
  id: string
  label: string
  subtitle?: string
}

export interface Activity {
  id: string
  workspaceId: string
  tableId?: string | null
  recordId?: string | null
  action: string
  payload: Record<string, unknown>
  createdAt: string
  actor: User
  table?: Pick<Table, "id" | "name" | "icon"> | null
}

export interface Comment {
  id: string
  recordId: string
  body: string
  createdAt: string
  updatedAt: string
  author: User
}

export type AutomationTrigger = "record.created" | "record.updated"

export type AutomationAction =
  | { type: "addComment"; body: string }
  | { type: "updateRecord"; values: Record<string, unknown> }
  | { type: "notify"; title: string; body?: string | null; recipients: Array<"actor" | "recordCreator" | "recordUpdater"> }

export interface AutomationRun {
  id: string
  ruleId: string
  recordId?: string | null
  status: "success" | "failed" | string
  error?: string | null
  result: Record<string, unknown>
  createdAt: string
}

export interface AutomationRule {
  id: string
  tableId: string
  name: string
  trigger: AutomationTrigger
  conditions: NonNullable<ViewConfig["filters"]>
  actions: AutomationAction[]
  enabled: boolean
  createdAt: string
  updatedAt: string
  createdBy?: User
  runs?: AutomationRun[]
}

export interface Notification {
  id: string
  userId: string
  actorId?: string | null
  workspaceId?: string | null
  tableId?: string | null
  recordId?: string | null
  type: string
  title: string
  body?: string | null
  payload: Record<string, unknown>
  readAt?: string | null
  createdAt: string
  actor?: User | null
  table?: (Pick<Table, "id" | "name" | "icon"> & { views?: Array<Pick<View, "id" | "name" | "type">> }) | null
}

export interface FormShare {
  id: string
  token: string
  tableId: string
  viewId: string
  enabled: boolean
  title?: string | null
  description?: string | null
  submitLabel?: string | null
  createdAt: string
  updatedAt: string
  createdBy?: User
}
