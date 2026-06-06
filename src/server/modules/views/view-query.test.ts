import { describe, expect, it } from "vitest"
import { applyViewQuery } from "@/server/modules/views/view-query"

const records = [
  {
    id: "1",
    tableId: "tbl",
    values: { name: "A", done: false, score: 2 },
    version: 1,
    createdById: "usr",
    updatedById: "usr",
    createdAt: new Date("2026-01-01"),
    updatedAt: new Date("2026-01-01"),
    deletedAt: null
  },
  {
    id: "2",
    tableId: "tbl",
    values: { name: "B", done: true, score: 8 },
    version: 1,
    createdById: "usr",
    updatedById: "usr",
    createdAt: new Date("2026-01-02"),
    updatedAt: new Date("2026-01-02"),
    deletedAt: null
  },
  {
    id: "3",
    tableId: "tbl",
    values: { name: "C", done: false, score: 5 },
    version: 1,
    createdById: "usr",
    updatedById: "usr",
    createdAt: new Date("2026-01-03"),
    updatedAt: new Date("2026-01-03"),
    deletedAt: null
  }
]

describe("view query", () => {
  it("filters with and conditions", () => {
    const result = applyViewQuery(records, {
      filters: {
        operator: "and",
        conditions: [
          { fieldId: "done", operator: "equals", value: false },
          { fieldId: "score", operator: "greaterThan", value: 3 }
        ]
      }
    })

    expect(result.map((record) => record.id)).toEqual(["3"])
  })

  it("sorts descending", () => {
    const result = applyViewQuery(records, {
      sorts: [{ fieldId: "score", direction: "desc" }]
    })

    expect(result.map((record) => record.id)).toEqual(["2", "3", "1"])
  })
})
