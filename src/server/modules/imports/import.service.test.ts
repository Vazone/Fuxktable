import { describe, expect, it } from "vitest"
import * as XLSX from "xlsx"
import { normalizeImportedFieldValue, rowsFromCsv, rowsFromWorkbookBase64 } from "@/server/modules/imports/import.service"

describe("table import parsing", () => {
  it("parses csv rows and headers", () => {
    const parsed = rowsFromCsv("名称,数量\n任务 A,3")

    expect(parsed.headers).toEqual(["名称", "数量"])
    expect(parsed.rows).toEqual([{ 名称: "任务 A", 数量: "3" }])
  })

  it("parses workbook rows and normalizes dates", () => {
    const workbook = XLSX.utils.book_new()
    const sheet = XLSX.utils.json_to_sheet([{ 名称: "任务 A", 开始日期: new Date("2026-06-01T00:00:00"), 数量: 5 }])
    XLSX.utils.book_append_sheet(workbook, sheet, "Sheet1")
    const buffer = XLSX.write(workbook, { type: "buffer", bookType: "xlsx" }) as Buffer
    const parsed = rowsFromWorkbookBase64(buffer.toString("base64"))

    expect(parsed.headers).toEqual(["名称", "开始日期", "数量"])
    expect(parsed.rows[0]).toMatchObject({ 名称: "任务 A", 数量: 5 })
    expect(parsed.rows[0].开始日期).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  })

  it("maps imported labels into select option ids and boolean text", () => {
    expect(
      normalizeImportedFieldValue(
        {
          type: "singleSelect",
          config: { options: [{ id: "doing", label: "进行中", color: "sky" }] }
        },
        "进行中"
      )
    ).toBe("doing")

    expect(normalizeImportedFieldValue({ type: "checkbox", config: {} }, "TRUE")).toBe(true)
    expect(normalizeImportedFieldValue({ type: "checkbox", config: {} }, "否")).toBe(false)
  })
})
