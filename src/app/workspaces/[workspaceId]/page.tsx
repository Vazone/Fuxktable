import WorkspaceClient from "@/components/workspaces/workspace-client"

export default async function WorkspacePage({ params }: { params: Promise<{ workspaceId: string }> }) {
  const { workspaceId } = await params
  return <WorkspaceClient workspaceId={workspaceId} />
}
