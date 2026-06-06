import { notFound } from "@/server/common/errors"
import { prisma } from "@/server/db/prisma"

export async function getBaseWithWorkspace(baseId: string) {
  const base = await prisma.base.findFirst({
    where: { id: baseId, deletedAt: null },
    include: { workspace: true }
  })
  if (!base || base.workspace.deletedAt) throw notFound("Base not found")
  return base
}

export async function getTableWithWorkspace(tableId: string) {
  const table = await prisma.dataTable.findFirst({
    where: { id: tableId, deletedAt: null },
    include: { base: { include: { workspace: true } } }
  })
  if (!table || table.base.deletedAt || table.base.workspace.deletedAt) throw notFound("Table not found")
  return table
}

export async function getFieldWithWorkspace(fieldId: string) {
  const field = await prisma.field.findFirst({
    where: { id: fieldId, deletedAt: null },
    include: { table: { include: { base: { include: { workspace: true } } } } }
  })
  if (!field || field.table.deletedAt || field.table.base.deletedAt || field.table.base.workspace.deletedAt) {
    throw notFound("Field not found")
  }
  return field
}

export async function getRecordWithWorkspace(recordId: string) {
  const record = await prisma.dataRecord.findFirst({
    where: { id: recordId, deletedAt: null },
    include: { table: { include: { base: { include: { workspace: true } } } } }
  })
  if (!record || record.table.deletedAt || record.table.base.deletedAt || record.table.base.workspace.deletedAt) {
    throw notFound("Record not found")
  }
  return record
}

export async function getViewWithWorkspace(viewId: string) {
  const view = await prisma.view.findFirst({
    where: { id: viewId, deletedAt: null },
    include: { table: { include: { base: { include: { workspace: true } } } } }
  })
  if (!view || view.table.deletedAt || view.table.base.deletedAt || view.table.base.workspace.deletedAt) {
    throw notFound("View not found")
  }
  return view
}
