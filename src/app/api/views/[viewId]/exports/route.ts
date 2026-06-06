import { NextResponse } from "next/server"
import { requireUser } from "@/server/auth/session"
import { apiHandler } from "@/server/common/http"
import { routeParams } from "@/server/common/route-params"
import { exportViewCsv } from "@/server/modules/views/view.service"

export async function POST(request: Request, context: { params: Promise<{ viewId: string }> }) {
  return apiHandler(async () => {
    const user = await requireUser(request)
    const { viewId } = await routeParams(context)
    const result = await exportViewCsv(user.id, viewId)
    return new NextResponse(result.csv, {
      status: 200,
      headers: {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": `attachment; filename*=UTF-8''${encodeURIComponent(result.filename)}`
      }
    })
  })
}
