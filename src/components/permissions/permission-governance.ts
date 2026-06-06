export type PermissionGovernanceMember = {
  userId: string
  role: string
  user?: { email?: string | null; name?: string | null }
}

export type PermissionGovernanceWorkspace = {
  ownerId: string
}

function memberLabel(member?: PermissionGovernanceMember | null) {
  return member?.user?.name || member?.user?.email || member?.userId || "未知成员"
}

export function workspaceOwnerIntegrity(workspace: PermissionGovernanceWorkspace, members: PermissionGovernanceMember[]) {
  const ownerMembers = members.filter((member) => member.role === "owner")
  const ownerIdMember = members.find((member) => member.userId === workspace.ownerId) ?? null
  const consistent = ownerMembers.length === 1 && ownerIdMember?.role === "owner" && ownerMembers[0]?.userId === workspace.ownerId
  return {
    consistent,
    ownerRoleCount: ownerMembers.length,
    ownerIdMemberRole: ownerIdMember?.role ?? null,
    ownerIdMemberLabel: memberLabel(ownerIdMember),
    ownerRoleLabels: ownerMembers.map(memberLabel)
  }
}
