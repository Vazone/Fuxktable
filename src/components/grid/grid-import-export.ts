"use client"

export type GridImportPayload = {
  createMissingFields: true
  csv?: string
  workbookBase64?: string
  filename?: string
}

function arrayBufferToBase64(buffer: ArrayBuffer) {
  const bytes = new Uint8Array(buffer)
  const chunks: string[] = []
  for (let index = 0; index < bytes.length; index += 8192) {
    chunks.push(String.fromCharCode(...bytes.slice(index, index + 8192)))
  }
  return btoa(chunks.join(""))
}

export async function buildGridImportPayload({ csvText, importFile }: { csvText: string; importFile: File | null }): Promise<GridImportPayload> {
  const payload: GridImportPayload = { createMissingFields: true }
  if (!importFile) {
    payload.csv = csvText
    return payload
  }

  if (importFile.name.toLowerCase().endsWith(".csv")) {
    payload.csv = await importFile.text()
    return payload
  }

  payload.workbookBase64 = arrayBufferToBase64(await importFile.arrayBuffer())
  payload.filename = importFile.name
  return payload
}

export function gridExportFileName({ tableName, viewName }: { tableName?: string; viewName: string }) {
  const sanitize = (value: string, fallback: string) => value.replace(/[\\/:*?"<>|]/g, "_").trim() || fallback
  return `${sanitize(tableName ?? "table", "table")}-${sanitize(viewName, "view")}.csv`
}

export async function downloadViewCsv({ viewId, tableName, viewName }: { viewId: string; tableName?: string; viewName: string }) {
  const response = await fetch(`/api/views/${viewId}/exports`, { method: "POST", credentials: "include" })
  if (!response.ok) throw new Error((await response.text()) || "导出失败")

  const blob = await response.blob()
  const url = URL.createObjectURL(blob)
  try {
    const link = document.createElement("a")
    link.href = url
    link.download = gridExportFileName({ tableName, viewName })
    link.click()
  } finally {
    URL.revokeObjectURL(url)
  }
}
