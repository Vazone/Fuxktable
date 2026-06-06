import { describe, expect, it } from "vitest"
import { clampPermissionPage, paginatePermissionItems, permissionPageCount } from "@/components/permissions/permission-pagination"

describe("permission pagination", () => {
  it("keeps empty lists on a single safe page", () => {
    expect(permissionPageCount(0)).toBe(1)
    expect(paginatePermissionItems([], 3)).toEqual({ items: [], page: 1, pageCount: 1, start: 0, end: 0, total: 0 })
  })

  it("returns the visible page range and items", () => {
    const result = paginatePermissionItems([1, 2, 3, 4, 5], 2, 2)
    expect(result).toEqual({ items: [3, 4], page: 2, pageCount: 3, start: 3, end: 4, total: 5 })
  })

  it("clamps invalid or out-of-range pages", () => {
    expect(clampPermissionPage(0, 20, 8)).toBe(1)
    expect(clampPermissionPage(Number.NaN, 20, 8)).toBe(1)
    expect(clampPermissionPage(99, 20, 8)).toBe(3)
  })
})
