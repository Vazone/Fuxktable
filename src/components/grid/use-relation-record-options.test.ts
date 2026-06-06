import { describe, expect, it } from "vitest"
import {
  buildRelationLoadingByField,
  buildRelationLookups,
  buildRelationOptionsByField,
  linkedTableIdsFor,
  mergeRecordOptions,
  relationFieldsFor,
  type RelationOptionsState
} from "@/components/grid/use-relation-record-options"
import type { Field, RecordOption } from "@/lib/types"

function field(input: Partial<Field> & Pick<Field, "id" | "type">): Field {
  return {
    id: input.id,
    tableId: input.tableId ?? "tbl_main",
    name: input.name ?? input.id,
    type: input.type,
    visibility: input.visibility ?? "workspace",
    config: input.config ?? {},
    isPrimary: input.isPrimary ?? false,
    isRequired: input.isRequired ?? false,
    sortOrder: input.sortOrder ?? 1
  }
}

describe("relation record option helpers", () => {
  it("merges options by id and keeps the first position stable", () => {
    expect(
      mergeRecordOptions(
        [
          { id: "rec_a", label: "A" },
          { id: "rec_b", label: "B" }
        ],
        [
          { id: "rec_b", label: "B updated" },
          { id: "rec_c", label: "C" }
        ]
      )
    ).toEqual([
      { id: "rec_a", label: "A" },
      { id: "rec_b", label: "B updated" },
      { id: "rec_c", label: "C" }
    ])
  })

  it("collects only valid link-record fields and unique linked table ids", () => {
    const fields = [
      field({ id: "name", type: "text" }),
      field({ id: "customer", type: "linkRecord", config: { linkedTableId: "tbl_customer" } }),
      field({ id: "blank", type: "linkRecord", config: {} }),
      field({ id: "customer2", type: "linkRecord", config: { linkedTableId: "tbl_customer" } }),
      field({ id: "project", type: "linkRecord", config: { linkedTableId: "tbl_project" } })
    ]

    expect(relationFieldsFor(fields).map((item) => item.id)).toEqual(["customer", "customer2", "project"])
    expect(linkedTableIdsFor(fields)).toEqual(["tbl_customer", "tbl_project"])
  })

  it("adds current-table record options for self-relation fields", () => {
    const relationFields = [
      field({ id: "parent", type: "linkRecord", config: { linkedTableId: "tbl_main" } }),
      field({ id: "customer", type: "linkRecord", config: { linkedTableId: "tbl_customer" } })
    ]
    const currentTableRecordOptions: RecordOption[] = [{ id: "rec_self", label: "Self task" }]
    const relationOptionsByTable: Record<string, RelationOptionsState> = {
      tbl_main: { items: [{ id: "rec_loaded", label: "Loaded self" }], total: 1, loading: false, loaded: true },
      tbl_customer: { items: [{ id: "rec_customer", label: "Customer" }], total: 1, loading: true, loaded: false }
    }

    expect(buildRelationOptionsByField({ currentTableRecordOptions, relationFields, relationOptionsByTable, tableId: "tbl_main" })).toEqual({
      parent: [
        { id: "rec_loaded", label: "Loaded self" },
        { id: "rec_self", label: "Self task" }
      ],
      customer: [{ id: "rec_customer", label: "Customer" }]
    })
  })

  it("builds per-field loading flags and lookup maps", () => {
    const relationFields = [
      field({ id: "customer", type: "linkRecord", config: { linkedTableId: "tbl_customer" } }),
      field({ id: "project", type: "linkRecord", config: { linkedTableId: "tbl_project" } })
    ]
    const relationOptionsByTable: Record<string, RelationOptionsState> = {
      tbl_customer: { items: [], total: 0, loading: true, loaded: false }
    }
    const optionsByField = {
      customer: [{ id: "rec_customer", label: "Customer" }],
      project: [{ id: "rec_project", label: "Project" }]
    }

    expect(buildRelationLoadingByField({ relationFields, relationOptionsByTable })).toEqual({
      customer: true,
      project: false
    })
    expect(buildRelationLookups(relationFields, optionsByField)).toEqual({
      customer: { rec_customer: { id: "rec_customer", label: "Customer" } },
      project: { rec_project: { id: "rec_project", label: "Project" } }
    })
  })
})
