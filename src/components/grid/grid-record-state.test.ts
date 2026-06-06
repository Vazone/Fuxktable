import { describe, expect, it } from "vitest"
import {
  appendUniqueRecords,
  clearSelectedRecord,
  patchRecordsValues,
  patchRecordValues,
  removeRecord,
  replaceRecord,
  replaceRecords,
  replaceSelectedRecord,
  replaceSelectedRecordFromList
} from "@/components/grid/grid-record-state"
import type { DataRecord } from "@/lib/types"

function record(id: string, values: Record<string, unknown> = {}, version = 1): DataRecord {
  return {
    id,
    tableId: "table_1",
    values,
    version,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z"
  }
}

describe("grid record state helpers", () => {
  it("appends paged records without duplicating existing ids", () => {
    expect(appendUniqueRecords([record("rec_1"), record("rec_2")], [record("rec_2"), record("rec_3")]).map((item) => item.id)).toEqual([
      "rec_1",
      "rec_2",
      "rec_3"
    ])
  })

  it("replaces one or many records while preserving row order", () => {
    const records = [record("rec_1", { name: "A" }), record("rec_2", { name: "B" })]

    expect(replaceRecord(records, record("rec_2", { name: "B2" }))).toEqual([record("rec_1", { name: "A" }), record("rec_2", { name: "B2" })])
    expect(replaceRecords(records, [record("rec_2", { name: "B3" }), record("rec_3", { name: "ignored" })])).toEqual([
      record("rec_1", { name: "A" }),
      record("rec_2", { name: "B3" })
    ])
  })

  it("patches optimistic values for single-cell and pasted updates", () => {
    const records = [record("rec_1", { name: "A", status: "todo" }), record("rec_2", { name: "B" })]
    const pastedValues = new Map<string, Record<string, unknown>>([
      ["rec_1", { name: "A pasted" }],
      ["rec_2", { status: "done" }]
    ])

    expect(patchRecordValues(records, "rec_1", { status: "doing" })).toEqual([
      record("rec_1", { name: "A", status: "doing" }),
      record("rec_2", { name: "B" })
    ])
    expect(patchRecordsValues(records, pastedValues)).toEqual([
      record("rec_1", { name: "A pasted", status: "todo" }),
      record("rec_2", { name: "B", status: "done" })
    ])
  })

  it("keeps selected records in sync with mutations", () => {
    const selected = record("rec_2", { name: "B" })
    const updated = record("rec_2", { name: "B updated" }, 2)

    expect(replaceSelectedRecord(selected, updated)).toEqual(updated)
    expect(replaceSelectedRecord(record("rec_1"), updated)).toEqual(record("rec_1"))
    expect(replaceSelectedRecordFromList(selected, [record("rec_3"), updated])).toEqual(updated)
    expect(replaceSelectedRecordFromList(selected, [record("rec_3")])).toEqual(selected)
    expect(clearSelectedRecord(selected, "rec_2")).toBeNull()
    expect(clearSelectedRecord(selected, "rec_1")).toEqual(selected)
  })

  it("removes records by id", () => {
    expect(removeRecord([record("rec_1"), record("rec_2")], "rec_1").map((item) => item.id)).toEqual(["rec_2"])
  })
})
