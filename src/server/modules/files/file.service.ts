import { z } from "zod"
import { badRequest, forbidden, notFound } from "@/server/common/errors"
import { storage } from "@/server/adapters"
import { prisma } from "@/server/db/prisma"
import { requirePermission } from "@/server/permissions/policy"
import { visibleFieldsForUser } from "@/server/modules/fields/field-visibility"
import { recordWhereForUser } from "@/server/modules/records/record-permissions"

export const uploadFileSchema = z.object({
  workspaceId: z.string().min(1),
  file: z.instanceof(File)
})

export async function uploadFile(userId: string, input: z.infer<typeof uploadFileSchema>) {
  await requirePermission(userId, input.workspaceId, "update")
  const maxMb = Number(process.env.MAX_UPLOAD_SIZE_MB ?? 20)
  if (input.file.size > maxMb * 1024 * 1024) throw badRequest(`File exceeds ${maxMb}MB`)

  const buffer = Buffer.from(await input.file.arrayBuffer())
  const stored = await storage.putObject({
    filename: input.file.name,
    mimeType: input.file.type || "application/octet-stream",
    body: buffer
  })

  return prisma.fileObject.create({
    data: {
      workspaceId: input.workspaceId,
      uploaderId: userId,
      filename: input.file.name,
      mimeType: input.file.type || "application/octet-stream",
      size: BigInt(stored.size),
      storageDriver: stored.driver,
      storageKey: stored.key
    }
  })
}

async function canDownloadWorkspaceFile(userId: string, file: { id: string; workspaceId: string }) {
  try {
    await requirePermission(userId, file.workspaceId, "read")
  } catch {
    return false
  }

  let managesWorkspace = false
  try {
    await requirePermission(userId, file.workspaceId, "manage")
    managesWorkspace = true
  } catch {
    // Continue with record/field scoped checks.
  }

  let referencedByActiveRecord = false
  const tables = await prisma.dataTable.findMany({
    where: { deletedAt: null, base: { workspaceId: file.workspaceId, deletedAt: null } },
    select: {
      id: true,
      fields: {
        where: { deletedAt: null, type: "attachment" },
        orderBy: { sortOrder: "asc" }
      }
    },
    orderBy: { sortOrder: "asc" }
  })

  for (const table of tables) {
    const visibleAttachmentFields = await visibleFieldsForUser(userId, table.id, table.fields).catch(() => [])
    const visibleAttachmentFieldIds = new Set(visibleAttachmentFields.map((field) => field.id))
    let scopedRecordWhere: Awaited<ReturnType<typeof recordWhereForUser>> | null | undefined
    for (const field of table.fields) {
      const referenceCount = await prisma.dataRecord.count({
        where: {
          tableId: table.id,
          deletedAt: null,
          values: {
            path: [field.id],
            array_contains: [file.id]
          }
        }
      })
      if (referenceCount === 0) continue
      referencedByActiveRecord = true
      if (!visibleAttachmentFieldIds.has(field.id)) continue
      if (scopedRecordWhere === undefined) {
        scopedRecordWhere = await recordWhereForUser(userId, table.id, "download").catch(() => null)
      }
      if (!scopedRecordWhere) continue
      const count = await prisma.dataRecord.count({
        where: {
          ...scopedRecordWhere,
          values: {
            path: [field.id],
            array_contains: [file.id]
          }
        }
      })
      if (count > 0) return true
    }
  }

  return managesWorkspace && !referencedByActiveRecord
}

export async function downloadFile(userId: string, fileId: string) {
  const file = await prisma.fileObject.findFirst({ where: { id: fileId, deletedAt: null } })
  if (!file) throw notFound("File not found")
  if (!(await canDownloadWorkspaceFile(userId, file))) throw forbidden()
  const body = await storage.getObject(file.storageKey)
  return {
    body,
    filename: file.filename,
    mimeType: file.mimeType || "application/octet-stream",
    size: file.size.toString()
  }
}
