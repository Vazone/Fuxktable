import { APP_NAME, APP_SLUG } from "@/lib/brand"
import { apiHandler } from "@/server/common/http"

export async function GET() {
  return apiHandler(async () => ({
    name: APP_SLUG,
    displayName: APP_NAME,
    version: "0.1.0"
  }))
}
