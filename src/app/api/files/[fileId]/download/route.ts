import { NextResponse } from "next/server"
import { requireUser } from "@/server/auth/session"
import { apiHandler } from "@/server/common/http"
import { routeParams } from "@/server/common/route-params"
import { downloadFile } from "@/server/modules/files/file.service"

export async function GET(request: Request, context: { params: Promise<{ fileId: string }> }) {
  return apiHandler(async () => {
    const user = await requireUser(request)
    const { fileId } = await routeParams(context)
    const file = await downloadFile(user.id, fileId)
    const body = new Uint8Array(file.body)
    return new NextResponse(body, {
      status: 200,
      headers: {
        "content-type": file.mimeType,
        "content-length": file.body.byteLength.toString(),
        "content-disposition": `attachment; filename*=UTF-8''${encodeURIComponent(file.filename)}`
      }
    })
  })
}
