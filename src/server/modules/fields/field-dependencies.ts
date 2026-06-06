import type { Field } from "@prisma/client"
import { formulaReferences } from "@/server/modules/records/formula"

type FieldLike = Pick<Field, "id" | "name" | "type" | "tableId" | "config">

export type FieldDependency = {
  fieldId: string
  fieldName: string
  fieldType: string
  reason: "lookupRelation" | "lookupTarget" | "rollupRelation" | "rollupTarget" | "formulaReference"
}

function configObject(field: FieldLike) {
  return field.config && typeof field.config === "object" && !Array.isArray(field.config) ? field.config as Record<string, unknown> : {}
}

function stringConfig(field: FieldLike, key: string) {
  const value = configObject(field)[key]
  return typeof value === "string" && value ? value : undefined
}

function formulaDependsOnField(candidate: FieldLike, field: FieldLike) {
  const expression = stringConfig(candidate, "formulaExpression")
  if (!expression || candidate.tableId !== field.tableId) return false
  try {
    const refs = formulaReferences(expression)
    return refs.includes(field.id) || refs.includes(field.name)
  } catch {
    return false
  }
}

export function fieldDependenciesForDelete(field: FieldLike, fields: FieldLike[]) {
  const dependencies: FieldDependency[] = []

  for (const candidate of fields) {
    if (candidate.id === field.id) continue
    if (candidate.type === "lookup") {
      if (stringConfig(candidate, "relationFieldId") === field.id) {
        dependencies.push({ fieldId: candidate.id, fieldName: candidate.name, fieldType: candidate.type, reason: "lookupRelation" })
      }
      if (stringConfig(candidate, "lookupFieldId") === field.id) {
        dependencies.push({ fieldId: candidate.id, fieldName: candidate.name, fieldType: candidate.type, reason: "lookupTarget" })
      }
    }
    if (candidate.type === "rollup") {
      if (stringConfig(candidate, "relationFieldId") === field.id) {
        dependencies.push({ fieldId: candidate.id, fieldName: candidate.name, fieldType: candidate.type, reason: "rollupRelation" })
      }
      if (stringConfig(candidate, "rollupFieldId") === field.id) {
        dependencies.push({ fieldId: candidate.id, fieldName: candidate.name, fieldType: candidate.type, reason: "rollupTarget" })
      }
    }
    if (candidate.type === "formula" && formulaDependsOnField(candidate, field)) {
      dependencies.push({ fieldId: candidate.id, fieldName: candidate.name, fieldType: candidate.type, reason: "formulaReference" })
    }
  }

  return dependencies
}
