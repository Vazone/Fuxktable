const workspaceRoleLabels: Record<string, string> = {
  owner: "所有者",
  admin: "管理员",
  editor: "编辑者",
  viewer: "查看者"
}

const memberRoleLabels: Record<string, string> = {
  manager: "管理者",
  editor: "编辑者",
  viewer: "查看者"
}

export function workspaceRoleLabel(role: string | null | undefined) {
  if (!role) return ""
  return workspaceRoleLabels[role] ?? role
}

export function memberRoleLabel(role: string | null | undefined) {
  if (!role) return ""
  return memberRoleLabels[role] ?? role
}
