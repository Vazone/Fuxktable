import { Prisma } from "@prisma/client"
import { badRequest, notFound } from "@/server/common/errors"
import { prisma } from "@/server/db/prisma"
import { requirePermission } from "@/server/permissions/policy"
import { removeAppMember, removeAppMemberSchema, updateAppAccess, updateAppAccessSchema, upsertAppMember, upsertAppMemberSchema } from "@/server/modules/apps/app.service"
import { updateField } from "@/server/modules/fields/field.service"
import { removeTableMember, removeTableMemberSchema, updateTableAccess, updateTableAccessSchema, upsertTableMember, upsertTableMemberSchema } from "@/server/modules/tables/table-permissions"
import { updateView, updateViewSchema } from "@/server/modules/views/view.service"
import { updateFieldSchema } from "@/server/common/schemas"
import {
  addWorkspaceMember,
  addWorkspaceMemberSchema,
  removeWorkspaceMember,
  removeWorkspaceMemberSchema
} from "@/server/modules/workspaces/workspace.service"

export const rollbackablePermissionActions = [
  "member.upserted",
  "member.removed",
  "app.access.updated",
  "app.member.upserted",
  "app.member.removed",
  "table.access.updated",
  "table.member.upserted",
  "table.member.removed",
  "field.updated",
  "view.updated"
] as const

type JsonRecord = Record<string, unknown>

function asObject(value: unknown): JsonRecord | null {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as JsonRecord) : null
}

function hasOwn(object: JsonRecord, key: string) {
  return Object.prototype.hasOwnProperty.call(object, key)
}

function requiredString(value: unknown, label: string) {
  if (typeof value !== "string" || !value.trim()) throw badRequest(`${label} is required for rollback`)
  return value
}

function changedAny(payload: JsonRecord, keys: string[]) {
  return keys.some((key) => hasOwn(payload, key))
}

function activityPayload(payload: unknown) {
  const object = asObject(payload)
  if (!object) throw badRequest("This permission activity has no rollback payload")
  return object
}

function beforeSnapshot(payload: JsonRecord) {
  const before = asObject(payload.before)
  if (!before) throw badRequest("This permission activity has no rollback snapshot")
  return before
}

function appRollbackInput(payload: JsonRecord, before: JsonRecord) {
  if (!changedAny(payload, ["visibility", "dashboardPolicy", "pageCopyPolicy"])) throw badRequest("This app activity did not change access settings")
  return updateAppAccessSchema.parse({
    visibility: hasOwn(payload, "visibility") ? before.visibility : undefined,
    dashboardPolicy: hasOwn(payload, "dashboardPolicy") ? before.dashboardPolicy : undefined,
    pageCopyPolicy: hasOwn(payload, "pageCopyPolicy") ? before.pageCopyPolicy : undefined
  })
}

function tableRollbackInput(payload: JsonRecord, before: JsonRecord) {
  if (!changedAny(payload, ["visibility", "recordScope", "recordOwnerFieldId", "recordRule", "recordRoleRules", "importPolicy", "exportPolicy", "downloadPolicy", "deletePolicy", "copyPolicy", "automationPolicy", "sharePolicy"])) {
    throw badRequest("This table activity did not change access settings")
  }
  const touchedRecordScope = changedAny(payload, ["recordScope", "recordOwnerFieldId", "recordRule"])
  return updateTableAccessSchema.parse({
    visibility: hasOwn(payload, "visibility") ? before.visibility : undefined,
    recordScope: touchedRecordScope ? before.recordScope : undefined,
    recordOwnerFieldId: touchedRecordScope ? before.recordOwnerFieldId ?? null : undefined,
    recordRule: touchedRecordScope ? before.recordRule ?? null : undefined,
    recordRoleRules: hasOwn(payload, "recordRoleRules") ? before.recordRoleRules : undefined,
    importPolicy: hasOwn(payload, "importPolicy") ? before.importPolicy : undefined,
    exportPolicy: hasOwn(payload, "exportPolicy") ? before.exportPolicy : undefined,
    downloadPolicy: hasOwn(payload, "downloadPolicy") ? before.downloadPolicy : undefined,
    deletePolicy: hasOwn(payload, "deletePolicy") ? before.deletePolicy : undefined,
    copyPolicy: hasOwn(payload, "copyPolicy") ? before.copyPolicy : undefined,
    automationPolicy: hasOwn(payload, "automationPolicy") ? before.automationPolicy : undefined,
    sharePolicy: hasOwn(payload, "sharePolicy") ? before.sharePolicy : undefined
  })
}

function fieldRollbackInput(payload: JsonRecord, before: JsonRecord) {
  const touchedRoles = changedAny(payload, ["readRoles", "updateRoles", "manageRoles"])
  if (!changedAny(payload, ["visibility", "readRoles", "updateRoles", "manageRoles", "name", "config", "isRequired", "sortOrder"])) {
    throw badRequest("This field activity did not change rollback-supported field settings")
  }
  return updateFieldSchema.parse({
    name: hasOwn(payload, "name") ? before.name : undefined,
    config: hasOwn(payload, "config") ? before.config : undefined,
    visibility: hasOwn(payload, "visibility") ? before.visibility : undefined,
    readRoles: touchedRoles ? before.readRoles : undefined,
    updateRoles: touchedRoles ? before.updateRoles : undefined,
    manageRoles: touchedRoles ? before.manageRoles : undefined,
    isRequired: hasOwn(payload, "isRequired") ? before.isRequired : undefined,
    sortOrder: hasOwn(payload, "sortOrder") ? before.sortOrder : undefined
  })
}

function viewRollbackInput(payload: JsonRecord, before: JsonRecord) {
  if (!hasOwn(payload, "visibility")) throw badRequest("This view activity did not change visibility")
  return updateViewSchema.parse({ visibility: before.visibility })
}

function memberRollbackInput(payload: JsonRecord, snapshot: JsonRecord) {
  return {
    email: requiredString(payload.email, "email"),
    role: requiredString(snapshot.role, "role")
  }
}

function grantSnapshots(value: unknown, idKey: "appId" | "tableId") {
  if (!Array.isArray(value)) return []
  return value
    .map((item) => asObject(item))
    .filter((item): item is JsonRecord => Boolean(item))
    .map((item) => ({
      id: requiredString(item[idKey], idKey),
      role: requiredString(item.role, "role")
    }))
}

async function restoreWorkspaceMemberGrants(requestUserId: string, workspaceId: string, email: string, before: JsonRecord) {
  const appGrants = grantSnapshots(before.appMembers, "appId")
  const tableGrants = grantSnapshots(before.tableMembers, "tableId")
  const existingApps = new Set(
    (
      await prisma.businessApp.findMany({
        where: { id: { in: appGrants.map((grant) => grant.id) }, workspaceId, deletedAt: null },
        select: { id: true }
      })
    ).map((app) => app.id)
  )
  const existingTables = new Set(
    (
      await prisma.dataTable.findMany({
        where: { id: { in: tableGrants.map((grant) => grant.id) }, deletedAt: null, base: { workspaceId } },
        select: { id: true }
      })
    ).map((table) => table.id)
  )

  let restoredAppMembers = 0
  let restoredTableMembers = 0
  for (const grant of appGrants) {
    if (!existingApps.has(grant.id)) continue
    await upsertAppMember(requestUserId, grant.id, upsertAppMemberSchema.parse({ email, role: grant.role }))
    restoredAppMembers += 1
  }
  for (const grant of tableGrants) {
    if (!existingTables.has(grant.id)) continue
    await upsertTableMember(requestUserId, grant.id, upsertTableMemberSchema.parse({ email, role: grant.role }))
    restoredTableMembers += 1
  }

  return {
    appMembers: { restored: restoredAppMembers, skipped: appGrants.length - restoredAppMembers },
    tableMembers: { restored: restoredTableMembers, skipped: tableGrants.length - restoredTableMembers }
  }
}

async function rollbackWorkspaceMember(requestUserId: string, workspaceId: string, action: string, payload: JsonRecord) {
  if (action === "member.upserted") {
    const before = asObject(payload.before)
    if (before) {
      const member = await addWorkspaceMember(requestUserId, workspaceId, addWorkspaceMemberSchema.parse(memberRollbackInput(payload, before)))
      return { ok: true, action, targetId: requiredString(payload.memberUserId, "memberUserId"), member }
    }
    const result = await removeWorkspaceMember(requestUserId, workspaceId, removeWorkspaceMemberSchema.parse({ email: requiredString(payload.email, "email") }))
    return { ok: true, action, targetId: requiredString(payload.memberUserId, "memberUserId"), result }
  }
  if (action === "member.removed") {
    const before = beforeSnapshot(payload)
    const email = requiredString(payload.email, "email")
    const member = await addWorkspaceMember(requestUserId, workspaceId, addWorkspaceMemberSchema.parse(memberRollbackInput(payload, before)))
    const restoredGrants = await restoreWorkspaceMemberGrants(requestUserId, workspaceId, email, before)
    return { ok: true, action, targetId: requiredString(payload.memberUserId, "memberUserId"), member, restoredGrants }
  }
  throw badRequest("Unsupported workspace member rollback action")
}

async function rollbackAppMember(requestUserId: string, action: string, payload: JsonRecord) {
  const appId = requiredString(payload.appId, "appId")
  if (action === "app.member.upserted") {
    const before = asObject(payload.before)
    if (before) {
      const result = await upsertAppMember(requestUserId, appId, upsertAppMemberSchema.parse(memberRollbackInput(payload, before)))
      return { ok: true, action, targetId: requiredString(payload.memberUserId, "memberUserId"), result }
    }
    const result = await removeAppMember(requestUserId, appId, removeAppMemberSchema.parse({ email: requiredString(payload.email, "email") }))
    return { ok: true, action, targetId: requiredString(payload.memberUserId, "memberUserId"), result }
  }
  if (action === "app.member.removed") {
    const before = beforeSnapshot(payload)
    const result = await upsertAppMember(requestUserId, appId, upsertAppMemberSchema.parse(memberRollbackInput(payload, before)))
    return { ok: true, action, targetId: requiredString(payload.memberUserId, "memberUserId"), result }
  }
  throw badRequest("Unsupported app member rollback action")
}

async function rollbackTableMember(requestUserId: string, action: string, payload: JsonRecord) {
  const tableId = requiredString(payload.tableId, "tableId")
  if (action === "table.member.upserted") {
    const before = asObject(payload.before)
    if (before) {
      const member = await upsertTableMember(requestUserId, tableId, upsertTableMemberSchema.parse(memberRollbackInput(payload, before)))
      return { ok: true, action, targetId: requiredString(payload.memberUserId, "memberUserId"), member }
    }
    const result = await removeTableMember(requestUserId, tableId, removeTableMemberSchema.parse({ email: requiredString(payload.email, "email") }))
    return { ok: true, action, targetId: requiredString(payload.memberUserId, "memberUserId"), result }
  }
  if (action === "table.member.removed") {
    const before = beforeSnapshot(payload)
    const member = await upsertTableMember(requestUserId, tableId, upsertTableMemberSchema.parse(memberRollbackInput(payload, before)))
    return { ok: true, action, targetId: requiredString(payload.memberUserId, "memberUserId"), member }
  }
  throw badRequest("Unsupported table member rollback action")
}

export async function rollbackPermissionActivity(requestUserId: string, workspaceId: string, activityId: string) {
  await requirePermission(requestUserId, workspaceId, "manage")
  const activity = await prisma.activity.findFirst({
    where: {
      id: activityId,
      workspaceId,
      action: { in: [...rollbackablePermissionActions] }
    },
    select: {
      id: true,
      action: true,
      payload: true
    }
  })
  if (!activity) throw notFound("Permission activity not found")

  const payload = activityPayload(activity.payload as Prisma.JsonValue)
  if (activity.action === "member.upserted" || activity.action === "member.removed") {
    return await rollbackWorkspaceMember(requestUserId, workspaceId, activity.action, payload)
  }
  if (activity.action === "app.member.upserted" || activity.action === "app.member.removed") {
    return await rollbackAppMember(requestUserId, activity.action, payload)
  }
  if (activity.action === "table.member.upserted" || activity.action === "table.member.removed") {
    return await rollbackTableMember(requestUserId, activity.action, payload)
  }
  const before = beforeSnapshot(payload)
  if (activity.action === "app.access.updated") {
    const appId = requiredString(payload.appId, "appId")
    const result = await updateAppAccess(requestUserId, appId, appRollbackInput(payload, before))
    return { ok: true, action: activity.action, activityId: activity.id, targetId: appId, app: result.app }
  }
  if (activity.action === "table.access.updated") {
    const tableId = requiredString(payload.tableId, "tableId")
    const table = await updateTableAccess(requestUserId, tableId, tableRollbackInput(payload, before))
    return { ok: true, action: activity.action, activityId: activity.id, targetId: tableId, table }
  }
  if (activity.action === "field.updated") {
    const fieldId = requiredString(payload.fieldId, "fieldId")
    const field = await updateField(requestUserId, fieldId, fieldRollbackInput(payload, before))
    return { ok: true, action: activity.action, activityId: activity.id, targetId: fieldId, field }
  }
  if (activity.action === "view.updated") {
    const viewId = requiredString(payload.viewId, "viewId")
    const view = await updateView(requestUserId, viewId, viewRollbackInput(payload, before))
    return { ok: true, action: activity.action, activityId: activity.id, targetId: viewId, view }
  }

  throw badRequest("Unsupported permission rollback action")
}
