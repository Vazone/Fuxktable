import { PublicFormClient } from "@/components/forms/public-form-client"

export default async function PublicFormPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  return <PublicFormClient token={token} />
}
