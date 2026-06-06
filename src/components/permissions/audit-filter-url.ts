export type AuditFilters = {
  action: string
  actorId: string
  tableId: string
  resourceType: string
  resourceId: string
  q: string
}

export type AuditFilterKey = keyof AuditFilters

export const emptyAuditFilters: AuditFilters = {
  action: "",
  actorId: "",
  tableId: "",
  resourceType: "",
  resourceId: "",
  q: ""
}

const auditFilterParams = [
  ["auditAction", "action"],
  ["auditActorId", "actorId"],
  ["auditTableId", "tableId"],
  ["auditResourceType", "resourceType"],
  ["auditResourceId", "resourceId"],
  ["auditQ", "q"]
] as const

export function auditFiltersFromParams(params: { get(name: string): string | null }): AuditFilters {
  return auditFilterParams.reduce<AuditFilters>(
    (filters, [paramKey, filterKey]) => ({
      ...filters,
      [filterKey]: params.get(paramKey) ?? ""
    }),
    { ...emptyAuditFilters }
  )
}

export function hasAuditFilters(filters: AuditFilters) {
  return Boolean(filters.action || filters.actorId || filters.tableId || filters.resourceType || filters.resourceId.trim() || filters.q.trim())
}

export function writeAuditFiltersToParams(params: URLSearchParams, filters: AuditFilters) {
  auditFilterParams.forEach(([paramKey, filterKey]) => {
    const value = filterKey === "resourceId" || filterKey === "q" ? filters[filterKey].trim() : filters[filterKey]
    if (value) {
      params.set(paramKey, value)
    } else {
      params.delete(paramKey)
    }
  })
}

export function clearAuditFilterValue(filters: AuditFilters, key: AuditFilterKey): AuditFilters {
  return { ...filters, [key]: "" }
}
