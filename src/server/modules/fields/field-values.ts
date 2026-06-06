import type { Field } from "@prisma/client"
import { badRequest } from "@/server/common/errors"

type FieldLike = Pick<Field, "id" | "name" | "type" | "config" | "isRequired">

function isEmpty(value: unknown) {
  return value === null || value === undefined || value === "" || (Array.isArray(value) && value.length === 0)
}

function optionIds(field: FieldLike) {
  const config = field.config as { options?: Array<{ id: string }> }
  return new Set((config.options ?? []).map((option) => option.id))
}

export function validateFieldValue(field: FieldLike, value: unknown) {
  if (field.type === "lookup" || field.type === "rollup" || field.type === "formula") throw badRequest(`${field.name} is a read-only computed field`)
  if (isEmpty(value)) {
    if (field.isRequired) throw badRequest(`${field.name} is required`)
    return null
  }

  switch (field.type) {
    case "text":
    case "longText":
      if (typeof value !== "string") throw badRequest(`${field.name} must be text`)
      return value
    case "number": {
      const numberValue = typeof value === "number" ? value : Number(value)
      if (!Number.isFinite(numberValue)) throw badRequest(`${field.name} must be a number`)
      return numberValue
    }
    case "singleSelect": {
      const allowed = optionIds(field)
      if (typeof value !== "string" || !allowed.has(value)) throw badRequest(`${field.name} must be a valid option`)
      return value
    }
    case "multiSelect": {
      const allowed = optionIds(field)
      if (!Array.isArray(value) || value.some((item) => typeof item !== "string" || !allowed.has(item))) {
        throw badRequest(`${field.name} must be valid options`)
      }
      return value
    }
    case "date": {
      if (typeof value !== "string" || Number.isNaN(Date.parse(value))) throw badRequest(`${field.name} must be a date`)
      return value.slice(0, 10)
    }
    case "checkbox":
      if (typeof value === "boolean") return value
      if (value === "true") return true
      if (value === "false") return false
      throw badRequest(`${field.name} must be true or false`)
    case "user":
    case "attachment":
    case "linkRecord":
      if (!Array.isArray(value) || value.some((item) => typeof item !== "string")) {
        throw badRequest(`${field.name} must be an array of ids`)
      }
      return value
    default:
      throw badRequest(`Unsupported field type: ${field.type}`)
  }
}

export function validateRecordValues(fields: FieldLike[], values: Record<string, unknown>, options?: { partial?: boolean }) {
  const next: Record<string, unknown> = {}
  const fieldById = new Map(fields.map((field) => [field.id, field]))

  for (const [fieldId, value] of Object.entries(values)) {
    const field = fieldById.get(fieldId)
    if (!field) throw badRequest(`Unknown field: ${fieldId}`)
    next[fieldId] = validateFieldValue(field, value)
  }

  if (!options?.partial) {
    for (const field of fields) {
      if (field.isRequired && !(field.id in next)) {
        throw badRequest(`${field.name} is required`)
      }
    }
  }

  return next
}
