import { z } from "zod"
import { Prisma } from "@prisma/client"
import { requireTablePermission } from "@/server/modules/tables/table-permissions"
import { getViewWithWorkspace } from "@/server/modules/tables/resource"

export const viewVisibilitySchema = z.enum(["workspace", "private"])

export function visibleViewWhere(userId: string): Prisma.ViewWhereInput {
  return {
    deletedAt: null,
    OR: [
      { visibility: "workspace" },
      { table: { base: { workspace: { members: { some: { userId, role: { in: ["owner", "admin"] } } } } } } },
      { table: { members: { some: { userId, role: "manager" } } } }
    ]
  }
}

export async function requireViewVisible(userId: string, viewId: string) {
  const view = await getViewWithWorkspace(viewId)
  await requireTablePermission(userId, view.tableId, view.visibility === "private" ? "manage" : "read")
  return view
}
