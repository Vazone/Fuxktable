import { z } from "zod"
import { Prisma } from "@prisma/client"
import { notFound } from "@/server/common/errors"
import { jsonObject } from "@/server/common/json"
import { createCommentSchema } from "@/server/common/schemas"
import { prisma } from "@/server/db/prisma"
import { requireRecordScope } from "@/server/modules/records/record-permissions"
import { getRecordWithWorkspace } from "@/server/modules/tables/resource"
import { createNotifications } from "@/server/modules/notifications/notification.service"

const commentInclude = {
  author: { select: { id: true, email: true, name: true, avatarUrl: true } }
} satisfies Prisma.CommentInclude

function preview(body: string) {
  return body.length > 80 ? `${body.slice(0, 77)}...` : body
}

export async function listRecordComments(userId: string, recordId: string) {
  const record = await getRecordWithWorkspace(recordId)
  await requireRecordScope(userId, record, "read")
  const comments = await prisma.comment.findMany({
    where: { recordId, deletedAt: null },
    include: commentInclude,
    orderBy: { createdAt: "asc" }
  })
  return { comments }
}

export async function createRecordComment(userId: string, recordId: string, input: z.infer<typeof createCommentSchema>) {
  const record = await getRecordWithWorkspace(recordId)
  await requireRecordScope(userId, record, "update")
  return prisma.$transaction(async (tx) => {
    const comment = await tx.comment.create({
      data: {
        recordId,
        authorId: userId,
        body: input.body
      },
      include: commentInclude
    })
    await tx.activity.create({
      data: {
        workspaceId: record.table.base.workspaceId,
        tableId: record.tableId,
        recordId,
        actorId: userId,
        action: "comment.created",
        payload: jsonObject({ commentId: comment.id, preview: preview(comment.body) })
      }
    })
    if (record.createdById !== userId) {
      await createNotifications(
        {
          userIds: [record.createdById],
          actorId: userId,
          workspaceId: record.table.base.workspaceId,
          tableId: record.tableId,
          recordId,
          type: "comment.created",
          title: "有新的记录评论",
          body: preview(comment.body),
          payload: { commentId: comment.id }
        },
        tx
      )
    }
    return comment
  })
}

export async function deleteComment(userId: string, commentId: string) {
  const comment = await prisma.comment.findFirst({
    where: { id: commentId, deletedAt: null },
    include: {
      author: { select: { id: true, email: true, name: true, avatarUrl: true } },
      record: { include: { table: { include: { base: { include: { workspace: true } } } } } }
    }
  })
  if (
    !comment ||
    comment.record.deletedAt ||
    comment.record.table.deletedAt ||
    comment.record.table.base.deletedAt ||
    comment.record.table.base.workspace.deletedAt
  ) {
    throw notFound("Comment not found")
  }

  await requireRecordScope(userId, comment.record, "update")
  if (comment.authorId !== userId) {
    await requireRecordScope(userId, comment.record, "delete")
  }

  await prisma.$transaction(async (tx) => {
    await tx.comment.update({
      where: { id: commentId },
      data: { deletedAt: new Date() }
    })
    await tx.activity.create({
      data: {
        workspaceId: comment.record.table.base.workspaceId,
        tableId: comment.record.tableId,
        recordId: comment.recordId,
        actorId: userId,
        action: "comment.deleted",
        payload: jsonObject({ commentId, preview: preview(comment.body) })
      }
    })
  })
  return { ok: true }
}
