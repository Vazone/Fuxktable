import { describe, expect, it } from "vitest"
import { appendComment, removeComment, requestedRecordIdFromSearch, requestedRecordToOpen } from "@/components/grid/use-grid-record-detail-actions"
import type { Comment, DataRecord } from "@/lib/types"

function record(id: string): DataRecord {
  return {
    id,
    tableId: "table_1",
    values: {},
    version: 1,
    createdAt: "2026-06-02T00:00:00.000Z",
    updatedAt: "2026-06-02T00:00:00.000Z"
  }
}

function comment(id: string): Comment {
  return {
    id,
    recordId: "rec_1",
    body: `评论 ${id}`,
    createdAt: "2026-06-02T00:00:00.000Z"
  }
}

describe("grid record detail actions", () => {
  it("extracts requested record id from location search", () => {
    expect(requestedRecordIdFromSearch("?recordId=rec_1&foo=bar")).toBe("rec_1")
    expect(requestedRecordIdFromSearch("?foo=bar")).toBeNull()
  })

  it("opens a requested record once when it is loaded", () => {
    const records = [record("rec_1"), record("rec_2")]

    expect(requestedRecordToOpen({ requestedRecordId: "rec_2", openedRequestedRecordId: null, records })?.id).toBe("rec_2")
    expect(requestedRecordToOpen({ requestedRecordId: "rec_2", openedRequestedRecordId: "rec_2", records })).toBeNull()
    expect(requestedRecordToOpen({ requestedRecordId: "missing", openedRequestedRecordId: null, records })).toBeNull()
  })

  it("updates comments immutably", () => {
    const first = comment("comment_1")
    const second = comment("comment_2")
    const comments = appendComment([first], second)

    expect(comments).toEqual([first, second])
    expect(removeComment(comments, "comment_1")).toEqual([second])
  })
})
