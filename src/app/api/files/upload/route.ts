import { requireUser } from "@/server/auth/session"
import { apiHandler } from "@/server/common/http"
import { uploadFile, uploadFileSchema } from "@/server/modules/files/file.service"

export async function POST(request: Request) {
  return apiHandler(async () => {
    const user = await requireUser(request)
    const form = await request.formData()
    const input = uploadFileSchema.parse({
      workspaceId: form.get("workspaceId"),
      file: form.get("file")
    })
    const file = await uploadFile(user.id, input)
    return {
      file: {
        ...file,
        size: file.size.toString()
      }
    }
  })
}
