import { describe, expect, it } from "vitest"
import { buildGridImportPayload, gridExportFileName } from "@/components/grid/grid-import-export"

describe("buildGridImportPayload", () => {
  it("uses pasted CSV text when no file is selected", async () => {
    await expect(buildGridImportPayload({ csvText: "名称,状态\n任务 A,待处理", importFile: null })).resolves.toEqual({
      createMissingFields: true,
      csv: "名称,状态\n任务 A,待处理"
    })
  })

  it("reads CSV file content", async () => {
    const file = new File(["名称,状态\n任务 B,进行中"], "tasks.csv", { type: "text/csv" })

    await expect(buildGridImportPayload({ csvText: "ignored", importFile: file })).resolves.toEqual({
      createMissingFields: true,
      csv: "名称,状态\n任务 B,进行中"
    })
  })

  it("encodes workbook files as base64 and preserves the filename", async () => {
    const file = new File([new Uint8Array([1, 2, 3, 4])], "tasks.xlsx")

    await expect(buildGridImportPayload({ csvText: "", importFile: file })).resolves.toEqual({
      createMissingFields: true,
      workbookBase64: "AQIDBA==",
      filename: "tasks.xlsx"
    })
  })

  it("sanitizes export filenames for common desktop filesystems", () => {
    expect(gridExportFileName({ tableName: "客户/商机:2026", viewName: "默认*视图?" })).toBe("客户_商机_2026-默认_视图_.csv")
    expect(gridExportFileName({ tableName: "   ", viewName: "" })).toBe("table-view.csv")
  })
})
