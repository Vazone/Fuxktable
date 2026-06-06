import { describe, expect, it, vi } from "vitest"
import { buildSelectFieldOptions, fieldOptionsToText, fieldSupportsOptionManagement, removedSelectFieldOptions } from "@/components/permissions/permission-field-options"

const field = {
  id: "field_123456",
  type: "singleSelect",
  config: {
    options: [
      { id: "todo", label: "待处理", color: "gray" },
      { id: "doing", label: "进行中", color: "sky" }
    ]
  }
}

describe("permission field option helpers", () => {
  it("renders existing select option labels as editable lines", () => {
    expect(fieldOptionsToText(field)).toBe("待处理\n进行中")
  })

  it("preserves existing option ids when labels are edited by position", () => {
    const options = buildSelectFieldOptions(field, "待处理\n已完成")
    expect(options).toEqual([
      { id: "todo", label: "待处理", color: "gray" },
      { id: "doing", label: "已完成", color: "sky" }
    ])
  })

  it("keeps an existing option id when the same label is reordered", () => {
    const options = buildSelectFieldOptions(field, "进行中\n待处理")
    expect(options.map((option) => option.id)).toEqual(["doing", "todo"])
  })

  it("creates stable shaped ids and colors for new option lines", () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date("2026-06-06T00:00:00.000Z"))
    const options = buildSelectFieldOptions(field, "待处理\n进行中\n已完成")
    expect(options[2]).toEqual({ id: "opt_123456_mq1l6o00_3", label: "已完成", color: "moss" })
    vi.useRealTimers()
  })

  it("detects removed options", () => {
    const options = buildSelectFieldOptions(field, "待处理")
    expect(removedSelectFieldOptions(field, options)).toEqual([{ id: "doing", label: "进行中", color: "sky" }])
  })

  it("only enables option management for select fields", () => {
    expect(fieldSupportsOptionManagement({ type: "singleSelect" })).toBe(true)
    expect(fieldSupportsOptionManagement({ type: "multiSelect" })).toBe(true)
    expect(fieldSupportsOptionManagement({ type: "formula" })).toBe(false)
  })
})
