export const permissionResourcePageSize = 8

export interface PermissionPagination<T> {
  items: T[]
  page: number
  pageCount: number
  start: number
  end: number
  total: number
}

function normalizePositiveInteger(value: number, fallback: number) {
  if (!Number.isFinite(value)) return fallback
  const normalized = Math.trunc(value)
  return normalized > 0 ? normalized : fallback
}

export function permissionPageCount(total: number, pageSize = permissionResourcePageSize) {
  const safeTotal = Math.max(0, Math.trunc(Number.isFinite(total) ? total : 0))
  const safePageSize = normalizePositiveInteger(pageSize, permissionResourcePageSize)
  return Math.max(1, Math.ceil(safeTotal / safePageSize))
}

export function clampPermissionPage(page: number, total: number, pageSize = permissionResourcePageSize) {
  const safePage = normalizePositiveInteger(page, 1)
  return Math.min(safePage, permissionPageCount(total, pageSize))
}

export function paginatePermissionItems<T>(items: T[], page: number, pageSize = permissionResourcePageSize): PermissionPagination<T> {
  const safePageSize = normalizePositiveInteger(pageSize, permissionResourcePageSize)
  const total = items.length
  const pageCount = permissionPageCount(total, safePageSize)
  const safePage = clampPermissionPage(page, total, safePageSize)
  if (total === 0) {
    return { items: [], page: safePage, pageCount, start: 0, end: 0, total }
  }
  const startIndex = (safePage - 1) * safePageSize
  const endIndex = Math.min(total, startIndex + safePageSize)
  return {
    items: items.slice(startIndex, endIndex),
    page: safePage,
    pageCount,
    start: startIndex + 1,
    end: endIndex,
    total
  }
}
