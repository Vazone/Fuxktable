import Papa from "papaparse"
import * as XLSX from "xlsx"
import { z } from "zod"
import { Prisma, type Field } from "@prisma/client"
import { badRequest } from "@/server/common/errors"
import { jsonObject } from "@/server/common/json"
import { prisma } from "@/server/db/prisma"
import { getTableWithWorkspace } from "@/server/modules/tables/resource"
import { requireTablePermission } from "@/server/modules/tables/table-permissions"
import { validateRecordValues } from "@/server/modules/fields/field-values"
import { visibleFieldsForUser } from "@/server/modules/fields/field-visibility"
import { withInferredSemantic } from "@/server/modules/fields/field-semantics"

export const importCsvSchema = z
  .object({
    csv: z.string().optional(),
    workbookBase64: z.string().optional(),
    filename: z.string().optional(),
    createMissingFields: z.boolean().default(true)
  })
  .refine((input) => Boolean(input.csv?.trim() || input.workbookBase64), "CSV text or workbookBase64 is required")

export function rowsFromCsv(csv: string) {
  const parsed = Papa.parse<Record<string, unknown>>(csv, {
    header: true,
    skipEmptyLines: true
  })

  if (parsed.errors.length > 0) throw badRequest("CSV parse failed", parsed.errors)
  return {
    rows: parsed.data,
    headers: parsed.meta.fields ?? []
  }
}

function dateString(value: Date) {
  const month = String(value.getMonth() + 1).padStart(2, "0")
  const day = String(value.getDate()).padStart(2, "0")
  return `${value.getFullYear()}-${month}-${day}`
}

function normalizeImportedValue(value: unknown) {
  if (value instanceof Date) return dateString(value)
  if (typeof value === "string") return value.trim()
  return value
}

export function rowsFromWorkbookBase64(workbookBase64: string) {
  const workbook = XLSX.read(Buffer.from(workbookBase64, "base64"), { type: "buffer", cellDates: true })
  const sheetName = workbook.SheetNames[0]
  if (!sheetName) throw badRequest("Workbook has no sheets")
  const sheet = workbook.Sheets[sheetName]
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: "" }).map((row) =>
    Object.fromEntries(Object.entries(row).map(([key, value]) => [key, normalizeImportedValue(value)]))
  )
  const headers = rows[0] ? Object.keys(rows[0]) : []
  return { rows, headers }
}

function textValues(rows: Array<Record<string, unknown>>, header: string) {
  return rows
    .map((row) => normalizeImportedValue(row[header]))
    .filter((value) => value !== null && value !== undefined && value !== "")
    .map((value) => String(value).trim())
}

function importOptionId(index: number) {
  return `opt_${index + 1}`
}

function inferImportedFieldDefinition(rows: Array<Record<string, unknown>>, header: string) {
  const values = rows.map((row) => row[header]).filter((value) => value !== null && value !== undefined && value !== "")
  if (values.length === 0) return { type: "text", config: {} }
  if (values.every((value) => typeof value === "number" || (typeof value === "string" && value !== "" && Number.isFinite(Number(value))))) {
    return { type: "number", config: {} }
  }
  if (values.every((value) => typeof value === "boolean" || ["true", "false", "TRUE", "FALSE", "是", "否"].includes(String(value)))) {
    return { type: "checkbox", config: {} }
  }
  if (values.every((value) => typeof value === "string" && !Number.isNaN(Date.parse(value)))) return { type: "date", config: {} }

  const distinctValues = [...new Set(textValues(rows, header))].filter(Boolean)
  const looksCategorical = /状态|阶段|优先级|分类|类型|类别|部门/.test(header)
  if (looksCategorical && distinctValues.length > 0 && distinctValues.length <= 30) {
    return {
      type: "singleSelect",
      config: {
        options: distinctValues.map((label, index) => ({
          id: importOptionId(index),
          label,
          color: ["gray", "sky", "moss", "gold", "berry"][index % 5]
        }))
      }
    }
  }

  return { type: "text", config: {} }
}

function selectOptionMaps(field: Pick<Field, "config">) {
  const config = field.config as { options?: Array<{ id: string; label: string }> }
  const byId = new Map((config.options ?? []).map((option) => [option.id, option.id]))
  const byLabel = new Map((config.options ?? []).map((option) => [option.label.trim(), option.id]))
  return { byId, byLabel }
}

function normalizeSelectValue(field: Pick<Field, "config">, value: unknown) {
  const text = String(normalizeImportedValue(value) ?? "").trim()
  if (!text) return null
  const { byId, byLabel } = selectOptionMaps(field)
  return byId.get(text) ?? byLabel.get(text) ?? text
}

function normalizeCheckboxValue(value: unknown) {
  if (typeof value === "boolean") return value
  const text = String(normalizeImportedValue(value) ?? "").trim().toLocaleLowerCase()
  if (["true", "1", "yes", "y", "on", "是", "已完成"].includes(text)) return true
  if (["false", "0", "no", "n", "off", "否", "未完成"].includes(text)) return false
  return value
}

function normalizeDateValue(value: unknown) {
  if (value instanceof Date) return dateString(value)
  if (typeof value === "number" && value > 20000 && value < 80000) {
    const parsed = XLSX.SSF.parse_date_code(value)
    if (parsed) return `${parsed.y}-${String(parsed.m).padStart(2, "0")}-${String(parsed.d).padStart(2, "0")}`
  }
  if (typeof value === "string") return value.trim()
  return value
}

export function normalizeImportedFieldValue(field: Pick<Field, "type" | "config">, value: unknown) {
  if (value === null || value === undefined || value === "") return null
  if (field.type === "checkbox") return normalizeCheckboxValue(value)
  if (field.type === "singleSelect") return normalizeSelectValue(field, value)
  if (field.type === "multiSelect") {
    const parts = Array.isArray(value)
      ? value
      : String(normalizeImportedValue(value) ?? "")
          .split(/[,，;；\n]/)
          .map((item) => item.trim())
    return parts.filter(Boolean).map((item) => normalizeSelectValue(field, item)).filter(Boolean)
  }
  if (field.type === "date") return normalizeDateValue(value)
  if (field.type === "user" || field.type === "attachment" || field.type === "linkRecord") {
    return String(normalizeImportedValue(value) ?? "")
      .split(/[,，;；\n]/)
      .map((item) => item.trim())
      .filter(Boolean)
  }
  return normalizeImportedValue(value)
}

export async function importCsv(userId: string, tableId: string, input: z.infer<typeof importCsvSchema>) {
  const table = await getTableWithWorkspace(tableId)
  await requireTablePermission(userId, tableId, "import")
  const canManageFields = await requireTablePermission(userId, tableId, "manage").then(() => true).catch(() => false)

  const parsed = input.workbookBase64 ? rowsFromWorkbookBase64(input.workbookBase64) : rowsFromCsv(input.csv ?? "")
  if (parsed.rows.length > 5000) throw badRequest("Import is limited to 5000 rows per request")

  return prisma.$transaction(async (tx) => {
    const fields = await tx.field.findMany({ where: { tableId, deletedAt: null }, orderBy: { sortOrder: "asc" } })
    const writableFields = await visibleFieldsForUser(userId, tableId, fields)
    const byName = new Map(writableFields.map((field) => [field.name, field]))
    const hiddenNames = new Set(fields.filter((field) => !writableFields.some((item) => item.id === field.id)).map((field) => field.name))
    const headers = parsed.headers
    const allFields = [...writableFields]

    for (const header of headers) {
      if (byName.has(header)) continue
      if (hiddenNames.has(header)) continue
      if (!input.createMissingFields) continue
      if (!canManageFields) throw badRequest("Creating missing fields during import requires table manager permission")
      const definition = inferImportedFieldDefinition(parsed.rows, header)
      const field = await tx.field.create({
        data: {
          tableId,
          name: header,
          type: definition.type,
          config: withInferredSemantic(header, definition.type, definition.config),
          sortOrder: (allFields.length + 1) * 1000,
          createdById: userId
        }
      })
      byName.set(header, field)
      allFields.push(field)
    }

    let success = 0
    const errors: Array<{ row: number; message: string }> = []
    for (const [index, row] of parsed.rows.entries()) {
      try {
        const values: Record<string, unknown> = {}
        for (const header of headers) {
          const field = byName.get(header)
          if (!field) continue
          if (field.type === "lookup" || field.type === "rollup" || field.type === "formula") continue
          values[field.id] = normalizeImportedFieldValue(field, row[header])
        }
        const normalized = validateRecordValues(allFields, values)
        const scopedValues =
          !canManageFields && table.recordScope === "ownerField" && table.recordOwnerFieldId
            ? { ...normalized, [table.recordOwnerFieldId]: [userId] }
            : normalized
        await tx.dataRecord.create({
          data: {
            tableId,
            values: scopedValues as Prisma.InputJsonObject,
            createdById: userId,
            updatedById: userId
          }
        })
        success += 1
      } catch (error) {
        errors.push({ row: index + 2, message: error instanceof Error ? error.message : String(error) })
      }
    }

    await tx.activity.create({
      data: {
        workspaceId: table.base.workspaceId,
        tableId,
        actorId: userId,
        action: input.workbookBase64 ? "import.excel.completed" : "import.csv.completed",
        payload: jsonObject({
          filename: input.filename,
          rows: parsed.rows.length,
          success,
          failed: errors.length,
          createdMissingFields: input.createMissingFields
        })
      }
    })

    return {
      success,
      failed: errors.length,
      errors
    }
  })
}
