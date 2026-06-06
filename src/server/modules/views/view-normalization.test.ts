import { describe, expect, it } from "vitest"
import { normalizeViewConfigForFields, type ViewFieldLike } from "@/server/modules/views/view-normalization"

const fields: ViewFieldLike[] = [
  { id: "done", type: "checkbox", config: {} },
  { id: "score", type: "number", config: {} },
  {
    id: "status",
    type: "singleSelect",
    config: { options: [{ id: "doing", label: "进行中", color: "sky" }] }
  }
]

describe("view config normalization", () => {
  it("casts filter values by field type", () => {
    const config = normalizeViewConfigForFields(
      {
        filters: {
          operator: "and",
          conditions: [
            { fieldId: "done", operator: "equals", value: "false" },
            { fieldId: "score", operator: "greaterThan", value: "3" },
            { fieldId: "status", operator: "equals", value: "进行中" }
          ]
        }
      },
      fields
    )

    expect(config.filters?.conditions).toEqual([
      { fieldId: "done", operator: "equals", value: false },
      { fieldId: "score", operator: "greaterThan", value: 3 },
      { fieldId: "status", operator: "equals", value: "doing" }
    ])
  })

  it("ignores filters for missing fields", () => {
    const config = normalizeViewConfigForFields(
      {
        filters: {
          operator: "and",
          conditions: [{ fieldId: "removed", operator: "equals", value: "x" }]
        }
      },
      fields
    )

    expect(config.filters?.conditions).toEqual([])
  })
})
