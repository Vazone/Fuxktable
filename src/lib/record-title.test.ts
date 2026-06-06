import { describe, expect, it } from "vitest"
import { plainFieldValueText, recordOption, recordTitle, type RecordTitleField } from "@/lib/record-title"

function field(overrides: Partial<RecordTitleField>): RecordTitleField {
  return {
    id: "field_1",
    name: "字段",
    type: "text",
    sortOrder: 1000,
    ...overrides
  }
}

describe("record title helpers", () => {
  it("uses the primary field as the record title", () => {
    const fields = [
      field({ id: "status", name: "状态", type: "singleSelect", sortOrder: 2000 }),
      field({ id: "name", name: "名称", isPrimary: true, sortOrder: 1000 })
    ]

    expect(recordTitle({ id: "rec_123456789", values: { name: "客户 A", status: "todo" } }, fields)).toBe("客户 A")
  })

  it("falls back to the first non-empty value", () => {
    const fields = [field({ id: "name", isPrimary: true }), field({ id: "owner", name: "负责人", sortOrder: 2000 })]

    expect(recordTitle({ id: "rec_123456789", values: { name: "", owner: "运营" } }, fields)).toBe("运营")
  })

  it("formats select option labels for titles and subtitles", () => {
    const status = field({
      id: "status",
      name: "状态",
      type: "singleSelect",
      config: { options: [{ id: "done", label: "已完成", color: "moss" }] }
    })

    expect(plainFieldValueText(status, "done")).toBe("已完成")
    expect(recordOption({ id: "rec_123456789", values: { status: "done" } }, [status])).toMatchObject({
      id: "rec_123456789",
      label: "已完成"
    })
  })
})
