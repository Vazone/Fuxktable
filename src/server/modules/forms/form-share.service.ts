import { randomBytes } from "node:crypto"
import { z } from "zod"
import { Prisma, type Field } from "@prisma/client"
import { badRequest, notFound } from "@/server/common/errors"
import { formShareOptionsSchema, createRecordSchema } from "@/server/common/schemas"
import { jsonObject } from "@/server/common/json"
import { prisma } from "@/server/db/prisma"
import { validateRecordValues } from "@/server/modules/fields/field-values"
import { createNotifications } from "@/server/modules/notifications/notification.service"
import { requireTablePermission } from "@/server/modules/tables/table-permissions"
import { orderFields, type ViewConfig } from "@/server/modules/views/view-query"
import { normalizeViewConfigForFields } from "@/server/modules/views/view-normalization"
import { runRecordAutomations } from "@/server/modules/automations/automation.service"
import { requireViewVisible } from "@/server/modules/views/view-permissions"

const formShareInclude = {
  createdBy: { select: { id: true, email: true, name: true, avatarUrl: true } },
  view: true,
  table: {
    include: {
      base: { include: { workspace: true } },
      fields: { where: { deletedAt: null }, orderBy: { sortOrder: "asc" }, include: { rolePolicies: true } }
    }
  }
} satisfies Prisma.FormShareInclude

function token() {
  return randomBytes(18).toString("base64url")
}

function isDeletedShare(share: Awaited<ReturnType<typeof prisma.formShare.findFirst>>): share is NonNullable<typeof share> {
  return Boolean(share?.deletedAt)
}

function assertFormView(view: { type: string; deletedAt: Date | null }) {
  if (view.deletedAt || view.type !== "form") throw badRequest("Only form views can be shared")
}

function formConfig(share: { title: string | null; description: string | null; submitLabel: string | null; view: { name: string; config: Prisma.JsonValue } }) {
  const config = (share.view.config ?? {}) as ViewConfig
  return {
    title: share.title ?? share.view.name,
    description: share.description ?? config.form?.description ?? "提交后会写入当前数据表",
    submitLabel: share.submitLabel ?? config.form?.submitLabel ?? "提交"
  }
}

function fieldAllowsPublicRead(field: Field & { rolePolicies?: Array<{ role: string; canRead: boolean; canUpdate?: boolean }> }) {
  if (field.visibility === "private") return false
  if (!field.rolePolicies || field.rolePolicies.length === 0) return true
  return field.rolePolicies.some((policy) => policy.role === "viewer" && policy.canRead)
}

function fieldAllowsPublicWrite(field: Field & { rolePolicies?: Array<{ role: string; canRead: boolean; canUpdate?: boolean }> }) {
  if (!fieldAllowsPublicRead(field)) return false
  if (!field.rolePolicies || field.rolePolicies.length === 0) return true
  return field.rolePolicies.some((policy) => policy.role === "viewer" && policy.canRead && policy.canUpdate)
}

function publicFields(fields: Array<Field & { rolePolicies?: Array<{ role: string; canRead: boolean; canUpdate?: boolean }> }>, config: ViewConfig) {
  return orderFields(fields, config).filter(
    (field) => fieldAllowsPublicWrite(field) && field.type !== "attachment" && field.type !== "lookup" && field.type !== "rollup" && field.type !== "formula"
  )
}

function publicPayload(share: NonNullable<Awaited<ReturnType<typeof getShareByToken>>>) {
  const fields = share.table.fields as Array<Field & { rolePolicies?: Array<{ role: string; canRead: boolean; canUpdate?: boolean }> }>
  const config = normalizeViewConfigForFields((share.view.config ?? {}) as ViewConfig, fields)
  return {
    share: {
      id: share.id,
      token: share.token,
      enabled: share.enabled,
      ...formConfig(share)
    },
    table: {
      id: share.table.id,
      name: share.table.name,
      icon: share.table.icon,
      workspaceName: share.table.base.workspace.name
    },
    view: {
      id: share.view.id,
      name: share.view.name,
      config
    },
    fields: publicFields(fields, config)
  }
}

async function uniqueToken() {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const value = token()
    const existing = await prisma.formShare.findUnique({ where: { token: value } })
    if (!existing) return value
  }
  throw new Error("Could not generate form token")
}

async function getShareByToken(tokenValue: string) {
  const share = await prisma.formShare.findFirst({
    where: { token: tokenValue, deletedAt: null, enabled: true },
    include: formShareInclude
  })
  if (
    !share ||
    share.view.deletedAt ||
    share.table.deletedAt ||
    share.table.base.deletedAt ||
    share.table.base.workspace.deletedAt ||
    share.view.type !== "form"
  ) {
    throw notFound("Form not found")
  }
  return share
}

export async function getOrCreateFormShare(userId: string, viewId: string, input?: z.infer<typeof formShareOptionsSchema>) {
  const view = await requireViewVisible(userId, viewId)
  assertFormView(view)
  await requireTablePermission(userId, view.tableId, "share")

  const existing = await prisma.formShare.findFirst({
    where: { viewId },
    include: formShareInclude
  })
  if (existing && !isDeletedShare(existing)) {
    if (!input || Object.keys(input).length === 0) return existing
    return updateFormShare(userId, viewId, input)
  }

  return prisma.$transaction(async (tx) => {
    const share = await tx.formShare.create({
      data: {
        token: await uniqueToken(),
        tableId: view.tableId,
        viewId,
        enabled: input?.enabled ?? true,
        title: input?.title ?? null,
        description: input?.description ?? null,
        submitLabel: input?.submitLabel ?? null,
        createdById: userId
      },
      include: formShareInclude
    })
    await tx.activity.create({
      data: {
        workspaceId: view.table.base.workspaceId,
        tableId: view.tableId,
        actorId: userId,
        action: "form.share.created",
        payload: jsonObject({ viewId, token: share.token, enabled: share.enabled })
      }
    })
    return share
  })
}

export async function getFormShare(userId: string, viewId: string) {
  const view = await requireViewVisible(userId, viewId)
  assertFormView(view)
  await requireTablePermission(userId, view.tableId, "share")
  const share = await prisma.formShare.findFirst({
    where: { viewId, deletedAt: null },
    include: formShareInclude
  })
  return { share }
}

export async function updateFormShare(userId: string, viewId: string, input: z.infer<typeof formShareOptionsSchema>) {
  const view = await requireViewVisible(userId, viewId)
  assertFormView(view)
  await requireTablePermission(userId, view.tableId, "share")
  const existing = await prisma.formShare.findFirst({ where: { viewId, deletedAt: null } })
  if (!existing) throw notFound("Form share not found")
  return prisma.$transaction(async (tx) => {
    const share = await tx.formShare.update({
      where: { id: existing.id },
      data: input,
      include: formShareInclude
    })
    await tx.activity.create({
      data: {
        workspaceId: view.table.base.workspaceId,
        tableId: view.tableId,
        actorId: userId,
        action: "form.share.updated",
        payload: jsonObject({ viewId, enabled: share.enabled })
      }
    })
    return share
  })
}

export async function getPublicForm(tokenValue: string) {
  const share = await getShareByToken(tokenValue)
  return publicPayload(share)
}

export async function submitPublicForm(tokenValue: string, input: z.infer<typeof createRecordSchema>) {
  const share = await getShareByToken(tokenValue)
  const fields = share.table.fields as Array<Field & { rolePolicies?: Array<{ role: string; canRead: boolean; canUpdate?: boolean }> }>
  const config = normalizeViewConfigForFields((share.view.config ?? {}) as ViewConfig, fields)
  const allowedFields = publicFields(fields, config)
  const values = validateRecordValues(allowedFields, input.values)

  const record = await prisma.$transaction(async (tx) => {
    const created = await tx.dataRecord.create({
      data: {
        tableId: share.tableId,
        values: values as Prisma.InputJsonObject,
        createdById: share.createdById,
        updatedById: share.createdById
      }
    })
    await tx.activity.create({
      data: {
        workspaceId: share.table.base.workspaceId,
        tableId: share.tableId,
        recordId: created.id,
        actorId: share.createdById,
        action: "form.submitted",
        payload: jsonObject({ viewId: share.viewId, shareId: share.id, values })
      }
    })
    await createNotifications(
      {
        userIds: [share.createdById],
        actorId: share.createdById,
        workspaceId: share.table.base.workspaceId,
        tableId: share.tableId,
        recordId: created.id,
        type: "form.submitted",
        title: "公开表单有新提交",
        body: share.view.name,
        payload: { viewId: share.viewId, shareId: share.id }
      },
      tx
    )
    return created
  })
  await runRecordAutomations(share.createdById, share.tableId, "record.created", record)
  return { record }
}
