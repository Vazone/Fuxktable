import { AppClient } from "@/components/apps/app-client"

export default async function AppPage({ params }: { params: Promise<{ appId: string }> }) {
  const { appId } = await params
  return <AppClient appId={appId} />
}
