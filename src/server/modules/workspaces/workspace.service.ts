import { z } from "zod"
import { Prisma } from "@prisma/client"
import { badRequest, forbidden, notFound } from "@/server/common/errors"
import { nameSchema, optionalIconSchema } from "@/server/common/schemas"
import { prisma } from "@/server/db/prisma"
import { can, requirePermission } from "@/server/permissions/policy"
import { createPermissionActivity } from "@/server/modules/permissions/permission-audit"
import { visibleTableWhere } from "@/server/modules/tables/table-permissions"

export const createWorkspaceSchema = z.object({
  name: nameSchema,
  icon: optionalIconSchema.default("W")
})

export const updateWorkspaceSchema = z.object({
  name: nameSchema.optional(),
  icon: optionalIconSchema.optional()
})

export const addWorkspaceMemberSchema = z.object({
  email: z.string().trim().email().transform((value) => value.toLocaleLowerCase()),
  role: z.enum(["admin", "editor", "viewer"]).default("viewer")
})

export const removeWorkspaceMemberSchema = z
  .object({
    email: z.string().trim().email().transform((value) => value.toLocaleLowerCase()).optional(),
    userId: z.string().min(1).optional(),
    invitationId: z.string().min(1).optional()
  })
  .refine((input) => Boolean(input.email || input.userId || input.invitationId), "email, userId or invitationId is required")

export const transferWorkspaceOwnerSchema = z.object({
  userId: z.string().min(1)
})

const workspaceInvitationStatuses = {
  pending: "pending",
  accepted: "accepted",
  cancelled: "cancelled"
} as const
const workspaceInvitationExpiryDays = 14

function workspaceInvitationExpiresAt(now = new Date()) {
  const expiresAt = new Date(now)
  expiresAt.setUTCDate(expiresAt.getUTCDate() + workspaceInvitationExpiryDays)
  return expiresAt
}

function activeInvitationWhere(workspaceId: string, email: string, now = new Date()): Prisma.WorkspaceInvitationWhereInput {
  return {
    workspaceId,
    email,
    status: workspaceInvitationStatuses.pending,
    OR: [{ expiresAt: null }, { expiresAt: { gt: now } }]
  }
}

function invitationAuditPayload(invitation: { id: string; email: string; role: string; status: string; expiresAt: Date | null }) {
  return {
    invitationId: invitation.id,
    email: invitation.email,
    role: invitation.role,
    status: invitation.status,
    expiresAt: invitation.expiresAt?.toISOString() ?? null
  }
}

export async function listWorkspaces(userId: string) {
  return prisma.workspace.findMany({
    where: {
      deletedAt: null,
      members: {
        some: {
          userId
        }
      }
    },
    include: {
      members: {
        where: { userId },
        select: { role: true }
      },
      bases: {
        where: { deletedAt: null },
        orderBy: { sortOrder: "asc" },
        select: { id: true, name: true, icon: true, color: true, sortOrder: true }
      },
      apps: {
        where: {
          deletedAt: null,
          OR: [{ visibility: "workspace" }, { members: { some: { userId } } }]
        },
        orderBy: { sortOrder: "asc" },
        select: { id: true, name: true, icon: true, color: true, description: true, sortOrder: true }
      }
    },
    orderBy: { createdAt: "asc" }
  })
}

export async function createWorkspace(userId: string, input: z.infer<typeof createWorkspaceSchema>) {
  return prisma.$transaction(async (tx) => {
    const workspace = await tx.workspace.create({
      data: {
        name: input.name,
        icon: input.icon,
        ownerId: userId
      }
    })
    await tx.workspaceMember.create({
      data: {
        workspaceId: workspace.id,
        userId,
        role: "owner"
      }
    })
    await tx.activity.create({
      data: {
        workspaceId: workspace.id,
        actorId: userId,
        action: "workspace.created",
        payload: { name: workspace.name } as Prisma.InputJsonObject
      }
    })
    return workspace
  })
}

export async function getWorkspace(userId: string, workspaceId: string) {
  const membership = await requirePermission(userId, workspaceId, "read")
  const tableWhere = await visibleTableWhere(userId, workspaceId)
  const canManageWorkspace = can(membership.role, "manage")
  const appWhere = can(membership.role, "manage")
    ? { deletedAt: null }
    : {
        deletedAt: null,
        OR: [{ visibility: "workspace" }, { members: { some: { userId } } }]
      }
  const workspace = await prisma.workspace.findFirst({
    where: { id: workspaceId, deletedAt: null },
    include: {
      members: {
        include: { user: { select: { id: true, email: true, name: true, avatarUrl: true } } },
        orderBy: { createdAt: "asc" }
      },
      bases: {
        where: { deletedAt: null },
        orderBy: { sortOrder: "asc" },
        include: {
          tables: {
            where: tableWhere,
            orderBy: { sortOrder: "asc" },
            select: { id: true, name: true, icon: true, sortOrder: true }
          }
        }
      },
      apps: {
        where: appWhere,
        orderBy: { sortOrder: "asc" },
        include: {
          pages: {
            where: { deletedAt: null },
            orderBy: { sortOrder: "asc" },
            include: {
              blocks: {
                orderBy: { sortOrder: "asc" }
              }
            }
          },
          base: {
            select: {
              id: true,
              name: true,
              icon: true,
              tables: {
                where: tableWhere,
                orderBy: { sortOrder: "asc" },
                select: { id: true, name: true, icon: true, sortOrder: true }
              }
            }
          }
        }
      }
    }
  })
  if (!workspace) throw notFound("Workspace not found")
  if (canManageWorkspace) {
    const invitations = await prisma.workspaceInvitation.findMany({
      where: {
        workspaceId,
        status: workspaceInvitationStatuses.pending,
        OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }]
      },
      include: { invitedBy: { select: { id: true, email: true, name: true, avatarUrl: true } } },
      orderBy: { createdAt: "desc" }
    })
    return { ...workspace, invitations }
  }
  return workspace
}

export async function updateWorkspace(userId: string, workspaceId: string, input: z.infer<typeof updateWorkspaceSchema>) {
  await requirePermission(userId, workspaceId, "manage")
  return prisma.workspace.update({
    where: { id: workspaceId },
    data: input
  })
}

export async function deleteWorkspace(userId: string, workspaceId: string) {
  const membership = await requirePermission(userId, workspaceId, "delete")
  if (membership.role !== "owner") throw forbidden("Only owner can delete workspace")
  return prisma.workspace.update({
    where: { id: workspaceId },
    data: { deletedAt: new Date() }
  })
}

export async function transferWorkspaceOwner(userId: string, workspaceId: string, input: z.infer<typeof transferWorkspaceOwnerSchema>) {
  return prisma.$transaction(async (tx) => {
    const workspace = await tx.workspace.findFirst({
      where: { id: workspaceId, deletedAt: null },
      select: { id: true, ownerId: true }
    })
    if (!workspace) throw notFound("Workspace not found")
    if (workspace.ownerId !== userId) throw forbidden("Only the current workspace owner can transfer ownership")
    if (input.userId === userId) throw badRequest("Target user is already the workspace owner")

    const [currentOwner, targetMember] = await Promise.all([
      tx.workspaceMember.findUnique({
        where: { workspaceId_userId: { workspaceId, userId } },
        include: { user: { select: { id: true, email: true, name: true, avatarUrl: true } } }
      }),
      tx.workspaceMember.findUnique({
        where: { workspaceId_userId: { workspaceId, userId: input.userId } },
        include: { user: { select: { id: true, email: true, name: true, avatarUrl: true } } }
      })
    ])
    if (!currentOwner || currentOwner.role !== "owner") throw forbidden("Current owner membership is inconsistent")
    if (!targetMember) throw badRequest("New owner must already be a workspace member")

    await tx.workspace.update({
      where: { id: workspaceId },
      data: { ownerId: input.userId }
    })
    await tx.workspaceMember.updateMany({
      where: { workspaceId, role: "owner", userId: { not: input.userId } },
      data: { role: "admin" }
    })
    const newOwner = await tx.workspaceMember.update({
      where: { workspaceId_userId: { workspaceId, userId: input.userId } },
      data: { role: "owner" },
      include: { user: { select: { id: true, email: true, name: true, avatarUrl: true } } }
    })

    await createPermissionActivity(tx, {
      workspaceId,
      actorId: userId,
      action: "member.owner.transferred",
      payload: {
        previousOwnerUserId: userId,
        previousOwnerEmail: currentOwner.user.email,
        previousOwnerRole: currentOwner.role,
        newOwnerUserId: input.userId,
        newOwnerEmail: targetMember.user.email,
        newOwnerPreviousRole: targetMember.role,
        before: {
          ownerId: userId,
          previousOwnerRole: currentOwner.role,
          newOwnerRole: targetMember.role
        },
        after: {
          ownerId: input.userId,
          previousOwnerRole: "admin",
          newOwnerRole: "owner"
        }
      } as Prisma.InputJsonObject
    })
    return {
      ok: true,
      previousOwner: { ...currentOwner, role: "admin" },
      owner: newOwner
    }
  })
}

export async function addWorkspaceMember(userId: string, workspaceId: string, input: z.infer<typeof addWorkspaceMemberSchema>) {
  await requirePermission(userId, workspaceId, "manage")
  const user = await prisma.user.findUnique({ where: { email: input.email } })
  const workspace = await prisma.workspace.findFirst({
    where: { id: workspaceId, deletedAt: null },
    select: { ownerId: true }
  })
  if (!workspace) throw notFound("Workspace not found")
  if (user?.id === workspace.ownerId) throw badRequest("Workspace owner role cannot be changed")

  if (!user) {
    return prisma.$transaction(async (tx) => {
      const now = new Date()
      const expiresAt = workspaceInvitationExpiresAt(now)
      const existing = await tx.workspaceInvitation.findFirst({
        where: activeInvitationWhere(workspaceId, input.email, now),
        orderBy: { createdAt: "desc" }
      })
      const invitation = existing
        ? await tx.workspaceInvitation.update({
            where: { id: existing.id },
            data: {
              role: input.role,
              invitedById: userId,
              expiresAt,
              cancelledAt: null,
              acceptedAt: null,
              acceptedById: null
            },
            include: { invitedBy: { select: { id: true, email: true, name: true, avatarUrl: true } } }
          })
        : await tx.workspaceInvitation.create({
            data: {
              workspaceId,
              email: input.email,
              role: input.role,
              invitedById: userId,
              expiresAt
            },
            include: { invitedBy: { select: { id: true, email: true, name: true, avatarUrl: true } } }
          })
      await createPermissionActivity(tx, {
        workspaceId,
        actorId: userId,
        action: "member.invited",
        payload: {
          ...invitationAuditPayload(invitation),
          before: existing ? invitationAuditPayload(existing) : null,
          after: invitationAuditPayload(invitation)
        } as Prisma.InputJsonObject
      })
      return { kind: "invitation" as const, invitation }
    })
  }

  return prisma.$transaction(async (tx) => {
    const existing = await tx.workspaceMember.findUnique({
      where: {
        workspaceId_userId: {
          workspaceId,
          userId: user.id
        }
      }
    })
    const member = await tx.workspaceMember.upsert({
      where: {
        workspaceId_userId: {
          workspaceId,
          userId: user.id
        }
      },
      create: {
        workspaceId,
        userId: user.id,
        role: input.role
      },
      update: {
        role: input.role
      },
      include: {
        user: { select: { id: true, email: true, name: true, avatarUrl: true } }
      }
    })
    await tx.workspaceInvitation.updateMany({
      where: activeInvitationWhere(workspaceId, input.email),
      data: {
        status: workspaceInvitationStatuses.accepted,
        acceptedById: user.id,
        acceptedAt: new Date()
      }
    })
    await createPermissionActivity(tx, {
      workspaceId,
      actorId: userId,
      action: "member.upserted",
      payload: {
        memberUserId: user.id,
        email: user.email,
        role: input.role,
        before: existing ? { role: existing.role } : null,
        after: { role: input.role }
      } as Prisma.InputJsonObject
    })
    return { kind: "member" as const, member }
  })
}

async function cancelWorkspaceInvitation(
  tx: Prisma.TransactionClient,
  actorId: string,
  workspaceId: string,
  where: Prisma.WorkspaceInvitationWhereInput
) {
  const invitation = await tx.workspaceInvitation.findFirst({
    where: {
      workspaceId,
      status: workspaceInvitationStatuses.pending,
      ...where
    },
    orderBy: { createdAt: "desc" }
  })
  if (!invitation) return { ok: true, removed: false, invitationCancelled: false }
  const cancelled = await tx.workspaceInvitation.update({
    where: { id: invitation.id },
    data: {
      status: workspaceInvitationStatuses.cancelled,
      cancelledAt: new Date()
    }
  })
  await createPermissionActivity(tx, {
    workspaceId,
    actorId,
    action: "member.invitation.cancelled",
    payload: {
      ...invitationAuditPayload(cancelled),
      before: invitationAuditPayload(invitation),
      after: invitationAuditPayload(cancelled)
    } as Prisma.InputJsonObject
  })
  return { ok: true, removed: true, invitationCancelled: true, invitationId: invitation.id }
}

export async function acceptPendingWorkspaceInvitationsForUser(tx: Prisma.TransactionClient, user: { id: string; email: string }) {
  const now = new Date()
  const invitations = await tx.workspaceInvitation.findMany({
    where: {
      email: user.email,
      status: workspaceInvitationStatuses.pending,
      OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
      workspace: { deletedAt: null }
    },
    include: { workspace: { select: { ownerId: true } } },
    orderBy: { createdAt: "asc" }
  })

  for (const invitation of invitations) {
    if (invitation.workspace.ownerId === user.id) {
      await tx.workspaceInvitation.update({
        where: { id: invitation.id },
        data: { status: workspaceInvitationStatuses.accepted, acceptedById: user.id, acceptedAt: now }
      })
      continue
    }
    const existing = await tx.workspaceMember.findUnique({
      where: {
        workspaceId_userId: {
          workspaceId: invitation.workspaceId,
          userId: user.id
        }
      }
    })
    const member = existing
      ? existing
      : await tx.workspaceMember.create({
          data: {
            workspaceId: invitation.workspaceId,
            userId: user.id,
            role: invitation.role
          }
        })
    const accepted = await tx.workspaceInvitation.update({
      where: { id: invitation.id },
      data: {
        status: workspaceInvitationStatuses.accepted,
        acceptedById: user.id,
        acceptedAt: now
      }
    })
    await createPermissionActivity(tx, {
      workspaceId: invitation.workspaceId,
      actorId: user.id,
      action: "member.invitation.accepted",
      payload: {
        ...invitationAuditPayload(accepted),
        memberUserId: user.id,
        invitedById: invitation.invitedById,
        before: existing ? { role: existing.role } : null,
        after: { role: member.role }
      } as Prisma.InputJsonObject
    })
  }
}

export async function removeWorkspaceMember(userId: string, workspaceId: string, input: z.infer<typeof removeWorkspaceMemberSchema>) {
  await requirePermission(userId, workspaceId, "manage")
  if (input.invitationId) {
    return prisma.$transaction((tx) => cancelWorkspaceInvitation(tx, userId, workspaceId, { id: input.invitationId }))
  }
  const targetUser = input.userId
    ? await prisma.user.findUnique({ where: { id: input.userId } })
    : await prisma.user.findUnique({ where: { email: input.email } })
  if (!targetUser) {
    if (input.email) return prisma.$transaction((tx) => cancelWorkspaceInvitation(tx, userId, workspaceId, { email: input.email }))
    throw notFound("User not found")
  }

  return prisma.$transaction(async (tx) => {
    const member = await tx.workspaceMember.findUnique({
      where: {
        workspaceId_userId: {
          workspaceId,
          userId: targetUser.id
        }
      }
    })
    if (!member) {
      if (input.email) return cancelWorkspaceInvitation(tx, userId, workspaceId, { email: input.email })
      return { ok: true, removed: false, memberUserId: targetUser.id }
    }
    if (member.role === "owner") throw badRequest("Workspace owner cannot be removed")

    const appMembers = await tx.appMember.findMany({
      where: {
        userId: targetUser.id,
        app: { workspaceId, deletedAt: null }
      },
      select: {
        appId: true,
        role: true,
        app: { select: { name: true } }
      },
      orderBy: { createdAt: "asc" }
    })
    const tableMembers = await tx.tableMember.findMany({
      where: {
        userId: targetUser.id,
        table: { deletedAt: null, base: { workspaceId } }
      },
      select: {
        tableId: true,
        role: true,
        table: { select: { name: true } }
      },
      orderBy: { createdAt: "asc" }
    })

    await tx.appMember.deleteMany({
      where: {
        userId: targetUser.id,
        app: { workspaceId }
      }
    })
    await tx.tableMember.deleteMany({
      where: {
        userId: targetUser.id,
        table: { base: { workspaceId } }
      }
    })
    await tx.workspaceMember.delete({
      where: {
        workspaceId_userId: {
          workspaceId,
          userId: targetUser.id
        }
      }
    })
    await createPermissionActivity(tx, {
      workspaceId,
      actorId: userId,
      action: "member.removed",
      payload: {
        memberUserId: targetUser.id,
        email: targetUser.email,
        role: member.role,
        before: {
          role: member.role,
          appMembers: appMembers.map((item) => ({ appId: item.appId, appName: item.app.name, role: item.role })),
          tableMembers: tableMembers.map((item) => ({ tableId: item.tableId, tableName: item.table.name, role: item.role }))
        },
        after: null
      } as Prisma.InputJsonObject
    })
    return { ok: true, removed: true, memberUserId: targetUser.id, role: member.role }
  })
}
