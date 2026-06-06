import { describe, expect, it } from "vitest"
import { buildGridPastePlan, parseClipboardTable } from "@/components/grid/grid-paste-utils"
import type { DataRecord, Field } from "@/lib/types"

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

function record(id: string, version = 1): DataRecord {
  return {
    id,
    tableId: "table_1",
    values: {},
    version,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z"
  }
}

describe("grid paste utils", () => {
  it("parses tabular clipboard text", () => {
    expect(parseClipboardTable("A\tB\nC\tD\n")).toEqual([
      ["A", "B"],
      ["C", "D"]
    ])
  })

  it("builds batch updates from a pasted range", () => {
    const fields = [
      field({ id: "name", type: "text" }),
      field({
        id: "status",
        type: "singleSelect",
        config: { options: [{ id: "todo", label: "待处理", color: "gray" }] }
      }),
      field({ id: "done", type: "checkbox" })
    ]

    const plan = buildGridPastePlan({
      records: [record("rec_1", 2), record("rec_2", 3)],
      fields,
      startRecordIndex: 0,
      startFieldIndex: 0,
      text: "任务 A\t待处理\t是\n任务 B\ttodo\tfalse"
    })

    expect(plan.records).toEqual([
      { id: "rec_1", version: 2, values: { name: "任务 A", status: "todo", done: true } },
      { id: "rec_2", version: 3, values: { name: "任务 B", status: "todo", done: false } }
    ])
    expect(plan.rowsUsed).toBe(2)
    expect(plan.cellsUsed).toBe(6)
  })

  it("clips pastes to loaded records, visible fields, and batch limits", () => {
    const plan = buildGridPastePlan({
      records: [record("rec_1"), record("rec_2")],
      fields: [field({ id: "name" }), field({ id: "file", type: "attachment" }), field({ id: "total", type: "formula" })],
      startRecordIndex: 1,
      startFieldIndex: 0,
      text: "任务 B\tignored\tignored\n任务 C\tignored\tignored",
      maxRecords: 1
    })

    expect(plan.records).toEqual([{ id: "rec_2", version: 1, values: { name: "任务 B" } }])
    expect(plan.cellsUsed).toBe(1)
  })
})
