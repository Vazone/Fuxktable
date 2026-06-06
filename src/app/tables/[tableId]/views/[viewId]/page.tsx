import GridPageClient from "@/components/grid/grid-page-client"

export default async function TableViewPage({ params }: { params: Promise<{ tableId: string; viewId: string }> }) {
  const { tableId, viewId } = await params
  return <GridPageClient tableId={tableId} viewId={viewId} />
}
