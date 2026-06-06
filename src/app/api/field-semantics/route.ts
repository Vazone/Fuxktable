import { apiHandler } from "@/server/common/http"
import { listFieldSemantics } from "@/server/modules/fields/field-semantics"

export async function GET() {
  return apiHandler(async () => listFieldSemantics())
}
