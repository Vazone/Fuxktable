import { forbidden } from "@/server/common/errors"
import { prisma } from "@/server/db/prisma"

export type Role = "owner" | "admin" | "editor" | "viewer"
export type Action = "read" | "create" | "update" | "delete" | "manage" | "import" | "export" | "download" | "copy" | "automate" | "share"

const rolePolicy: Record<Role, Action[]> = {
  owner: ["read", "create", "update", "delete", "manage", "import", "export", "download", "copy", "automate", "share"],
  admin: ["read", "create", "update", "delete", "manage", "import", "export", "download", "copy", "automate", "share"],
  editor: ["read", "create", "update", "delete", "import", "export", "download", "copy"],
  viewer: ["read", "export", "download"]
}

export function can(role: Role, action: Action) {
  return rolePolicy[role].includes(action)
}

export async function getMembership(userId: string, workspaceId: string) {
  const membership = await prisma.workspaceMember.findUnique({
    where: {
      workspaceId_userId: {
        workspaceId,
        userId
      }
    }
  })
  return membership ? { ...membership, role: membership.role as Role } : null
}

export async function requirePermission(userId: string, workspaceId: string, action: Action) {
  const membership = await getMembership(userId, workspaceId)
  if (!membership || !can(membership.role, action)) {
    throw forbidden()
  }
  return membership
}
