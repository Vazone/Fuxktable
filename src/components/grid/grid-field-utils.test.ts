import { describe, expect, it } from "vitest"
import { defaultDateField, defaultKanbanGroupField, fieldMetaLabel, normalizeValue, semanticRoleLabel, visibleFields } from "@/components/grid/grid-field-utils"
import type { Field } from "@/lib/types"

function field(overrides: Partial<Field>): Field {
  return {
    id: "field_1",
    tableId: "table_1",
    name: "字段",
    type: "text",
    config: {},
    isPrimary: false,
    isRequired: false,
    sortOrder: 1000,
    ...overrides
  }
}

describe("grid field utils", () => {
  it("orders visible fields by view order before base sort order", () => {
    const first = field({ id: "first", sortOrder: 1 })
    const second = field({ id: "second", sortOrder: 2 })
    const third = field({ id: "third", sortOrder: 3 })

    expect(visibleFields([first, second, third], { fieldOrder: ["third", "first"], hiddenFieldIds: ["second"] }).map((item) => item.id)).toEqual([
      "third",
      "first"
    ])
  })

  it("prefers due date fields when choosing a default date", () => {
    const start = field({ id: "start", type: "date", config: { semantic: { role: "startDate" } } })
    const due = field({ id: "due", type: "date", config: { semantic: { role: "dueDate" } } })

    expect(defaultDateField([start, due])?.id).toBe("due")
  })

  it("prefers selectable fields for kanban grouping", () => {
    const primary = field({ id: "name", isPrimary: true, sortOrder: 1 })
    const done = field({ id: "done", type: "checkbox", sortOrder: 2 })
    const status = field({ id: "status", type: "singleSelect", sortOrder: 3 })

    expect(defaultKanbanGroupField([primary, done, status])?.id).toBe("status")
    expect(defaultKanbanGroupField([primary, done])?.id).toBe("done")
  })

  it("normalizes form input values by field type", () => {
    expect(normalizeValue(field({ type: "number" }), "12")).toBe(12)
    expect(normalizeValue(field({ type: "checkbox" }), "true")).toBe(true)
    expect(normalizeValue(field({ type: "checkbox" }), "是")).toBe(true)
    expect(normalizeValue(field({ type: "checkbox" }), "否")).toBe(false)
    expect(normalizeValue(field({ type: "multiSelect" }), "todo,done")).toEqual(["todo", "done"])
    expect(normalizeValue(field({ type: "linkRecord" }), "rec_1,rec_2")).toEqual(["rec_1", "rec_2"])
    expect(normalizeValue(field({ type: "lookup" }), "derived")).toBeNull()
    expect(normalizeValue(field({ type: "rollup" }), "2")).toBeNull()
    expect(normalizeValue(field({ type: "formula" }), "2")).toBeNull()
    expect(normalizeValue(field({ type: "text" }), "")).toBeNull()
  })

  it("localizes field type and semantic labels", () => {
    expect(fieldMetaLabel(field({ type: "singleSelect" }))).toBe("单选")
    expect(fieldMetaLabel(field({ type: "date", config: { semantic: { role: "dueDate" } } }))).toBe("截止日期")
    expect(semanticRoleLabel("status")).toBe("状态")
    expect(semanticRoleLabel("unknownRole")).toBe("unknownRole")
  })
})
