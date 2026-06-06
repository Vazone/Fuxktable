import { WorkspacePermissionsClient } from "@/components/permissions/workspace-permissions-client"

export default async function WorkspacePermissionsPage({ params }: { params: Promise<{ workspaceId: string }> }) {
  const { workspaceId } = await params
  return <WorkspacePermissionsClient workspaceId={workspaceId} />
}
