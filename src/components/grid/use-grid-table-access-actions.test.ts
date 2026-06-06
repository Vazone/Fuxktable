import { describe, expect, it } from "vitest"
import {
  buildTableAccessPayload,
  mergeTableAccessUpdate,
  removeTableMemberFromTable,
  tableAccessDraftFromTable,
  upsertTableMember
} from "@/components/grid/use-grid-table-access-actions"
import type { Table, TableMember } from "@/lib/types"

function table(overrides: Partial<Table> = {}): Table {
  return {
    id: "table_1",
    baseId: "base_1",
    name: "表",
    members: [],
    ...overrides
  }
}

function member(overrides: Partial<TableMember>): TableMember {
  return {
    id: "member_1",
    tableId: "table_1",
    userId: "user_1",
    role: "viewer",
    ...overrides
  }
}

describe("grid table access actions", () => {
  it("builds access drafts and payloads from table settings", () => {
    expect(tableAccessDraftFromTable(null)).toEqual({
      accessDraft: "workspace",
      recordScopeDraft: "workspace",
      recordOwnerFieldIdDraft: ""
    })
    expect(tableAccessDraftFromTable({ visibility: "private", recordScope: "ownerField", recordOwnerFieldId: "field_user" })).toEqual({
      accessDraft: "private",
      recordScopeDraft: "ownerField",
      recordOwnerFieldIdDraft: "field_user"
    })
    expect(buildTableAccessPayload({ accessDraft: "private", recordScopeDraft: "creator", recordOwnerFieldIdDraft: "field_user" })).toEqual({
      visibility: "private",
      recordScope: "creator",
      recordOwnerFieldId: null
    })
    expect(buildTableAccessPayload({ accessDraft: "private", recordScopeDraft: "ownerField", recordOwnerFieldIdDraft: "field_user" })).toEqual({
      visibility: "private",
      recordScope: "ownerField",
      recordOwnerFieldId: "field_user"
    })
  })

  it("merges access updates without dropping table metadata", () => {
    const current = table({ icon: "T", visibility: "workspace", recordScope: "workspace" })
    const updated = mergeTableAccessUpdate(current, {
      visibility: "private",
      recordScope: "ownerField",
      recordOwnerFieldId: "field_user",
      members: [member({ id: "member_2", userId: "user_2" })]
    })

    expect(updated).toMatchObject({
      id: "table_1",
      icon: "T",
      visibility: "private",
      recordScope: "ownerField",
      recordOwnerFieldId: "field_user",
      members: [{ userId: "user_2" }]
    })
  })

  it("upserts and removes table members by user id", () => {
    const current = table({ members: [member({ id: "old", userId: "user_1", role: "viewer" })] })
    const upserted = upsertTableMember(current, member({ id: "new", userId: "user_1", role: "manager" }))
    expect(upserted?.members).toEqual([member({ id: "new", userId: "user_1", role: "manager" })])

    const removed = removeTableMemberFromTable(table({ members: [member({ userId: "user_1" }), member({ id: "member_2", userId: "user_2" })] }), "user_1")
    expect(removed?.members).toEqual([member({ id: "member_2", userId: "user_2" })])
  })
})
