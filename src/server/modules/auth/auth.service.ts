import { z } from "zod"
import { conflict, unauthorized } from "@/server/common/errors"
import { prisma } from "@/server/db/prisma"
import { createSessionToken } from "@/server/auth/session"
import { hashPassword, verifyPassword } from "@/server/auth/password"
import { acceptPendingWorkspaceInvitationsForUser } from "@/server/modules/workspaces/workspace.service"

export const registerSchema = z.object({
  email: z.string().trim().email().max(240).transform((value) => value.toLocaleLowerCase()),
  password: z.string().min(8).max(120),
  name: z.string().trim().min(1).max(80)
})

export const loginSchema = z.object({
  email: z.string().trim().email().transform((value) => value.toLocaleLowerCase()),
  password: z.string().min(1)
})

export async function register(input: z.infer<typeof registerSchema>) {
  const existing = await prisma.user.findUnique({ where: { email: input.email } })
  if (existing) throw conflict("Email is already registered")

  const passwordHash = await hashPassword(input.password)
  const user = await prisma.$transaction(async (tx) => {
    const created = await tx.user.create({
      data: {
        email: input.email,
        name: input.name,
        passwordHash
      },
      select: { id: true, email: true, name: true, avatarUrl: true, createdAt: true }
    })
    await acceptPendingWorkspaceInvitationsForUser(tx, created)
    return created
  })

  return {
    user,
    token: createSessionToken(user)
  }
}

export async function login(input: z.infer<typeof loginSchema>) {
  const user = await prisma.user.findUnique({ where: { email: input.email } })
  if (!user || !(await verifyPassword(input.password, user.passwordHash))) {
    throw unauthorized("Invalid email or password")
  }

  return {
    user: {
      id: user.id,
      email: user.email,
      name: user.name,
      avatarUrl: user.avatarUrl,
      createdAt: user.createdAt
    },
    token: createSessionToken(user)
  }
}

export async function getMe(userId: string) {
  return prisma.user.findUniqueOrThrow({
    where: { id: userId },
    select: {
      id: true,
      email: true,
      name: true,
      avatarUrl: true,
      createdAt: true,
      memberships: {
        include: {
          workspace: {
            select: {
              id: true,
              name: true,
              icon: true,
              createdAt: true,
              updatedAt: true
            }
          }
        },
        orderBy: { createdAt: "asc" }
      }
    }
  })
}
