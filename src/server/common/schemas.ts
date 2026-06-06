import { z } from "zod"

export const idSchema = z.string().min(1)
export const nameSchema = z.string().trim().min(1).max(120)
export const optionalIconSchema = z.string().trim().max(16).optional().nullable()

export const fieldTypeSchema = z.enum(["text", "longText", "number", "singleSelect", "multiSelect", "date", "checkbox", "user", "attachment", "linkRecord", "lookup", "rollup", "formula"])
export const fieldRoleSchema = z.enum(["viewer", "editor", "manager"])

export const selectOptionSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1).max(80),
  color: z.string().min(1).max(40).default("gray")
})

export const fieldConfigSchema = z
  .object({
    options: z.array(selectOptionSchema).optional(),
    linkedTableId: z.string().min(1).optional(),
    relationMode: z.enum(["one", "many"]).optional(),
    relationFieldId: z.string().min(1).optional(),
    lookupFieldId: z.string().min(1).optional(),
    rollupFieldId: z.string().min(1).optional(),
    rollupFunction: z.enum(["count", "countValues", "sum", "avg", "min", "max"]).optional(),
    formulaExpression: z.string().trim().min(1).max(500).optional()
  })
  .passthrough()

export const filterConditionSchema = z.object({
  fieldId: z.string().min(1),
  operator: z.enum([
    "equals",
    "notEquals",
    "contains",
    "notContains",
    "isEmpty",
    "isNotEmpty",
    "greaterThan",
    "lessThan",
    "before",
    "after",
    "between"
  ]),
  value: z.unknown().optional()
})

export const filtersSchema = z.object({
  operator: z.enum(["and", "or"]).default("and"),
  conditions: z.array(filterConditionSchema).default([])
})

export const sortSchema = z.object({
  fieldId: z.string().min(1),
  direction: z.enum(["asc", "desc"])
})

export const viewConfigSchema = z
  .object({
    filters: filtersSchema.optional(),
    sorts: z.array(sortSchema).optional(),
    hiddenFieldIds: z.array(z.string()).optional(),
    fieldOrder: z.array(z.string()).optional(),
    fieldWidths: z.record(z.number().min(60).max(800)).optional(),
    rowHeight: z.enum(["compact", "medium", "tall"]).optional(),
    kanban: z
      .object({
        groupFieldId: z.string().optional(),
        titleFieldId: z.string().optional()
      })
      .optional(),
    calendar: z
      .object({
        dateFieldId: z.string().optional(),
        titleFieldId: z.string().optional()
      })
      .optional(),
    form: z
      .object({
        description: z.string().max(500).optional(),
        submitLabel: z.string().max(40).optional()
      })
      .optional(),
    gantt: z
      .object({
        startFieldId: z.string().optional(),
        endFieldId: z.string().optional(),
        titleFieldId: z.string().optional(),
        groupFieldId: z.string().optional()
      })
      .optional(),
    dashboard: z
      .object({
        groupFieldId: z.string().optional(),
        metricFieldId: z.string().optional(),
        dateFieldId: z.string().optional()
      })
      .optional()
  })
  .passthrough()

export const createFieldSchema = z.object({
  name: nameSchema,
  type: fieldTypeSchema,
  config: fieldConfigSchema.default({}),
  visibility: z.enum(["workspace", "private"]).default("workspace"),
  readRoles: z.array(fieldRoleSchema).optional(),
  updateRoles: z.array(fieldRoleSchema).optional(),
  manageRoles: z.array(fieldRoleSchema).optional(),
  isRequired: z.boolean().default(false)
})

export const updateFieldSchema = z.object({
  name: nameSchema.optional(),
  config: fieldConfigSchema.optional(),
  visibility: z.enum(["workspace", "private"]).optional(),
  readRoles: z.array(fieldRoleSchema).nullable().optional(),
  updateRoles: z.array(fieldRoleSchema).nullable().optional(),
  manageRoles: z.array(fieldRoleSchema).nullable().optional(),
  isRequired: z.boolean().optional(),
  sortOrder: z.number().int().optional()
})

export const createRecordSchema = z.object({
  values: z.record(z.unknown()).default({})
})

export const updateRecordSchema = z.object({
  values: z.record(z.unknown()),
  version: z.number().int().positive().optional()
})

export const approvalActionSchema = z.enum(["submit", "approve", "reject", "reopen"])

export const approvalTransitionSchema = z.object({
  action: approvalActionSchema,
  comment: z.string().trim().max(500).optional(),
  version: z.number().int().positive().optional()
})

export const batchCreateRecordsSchema = z.object({
  records: z.array(createRecordSchema).min(1).max(100)
})

export const batchUpdateRecordsSchema = z.object({
  records: z
    .array(
      z.object({
        id: idSchema,
        values: z.record(z.unknown()),
        version: z.number().int().positive().optional()
      })
    )
    .min(1)
    .max(100)
})

export const batchDeleteRecordsSchema = z.object({
  ids: z.array(idSchema).min(1).max(100)
})

export const createCommentSchema = z.object({
  body: z.string().trim().min(1).max(2000)
})

export const automationTriggerSchema = z.enum(["record.created", "record.updated"])

export const automationActionSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("addComment"),
    body: z.string().trim().min(1).max(2000)
  }),
  z.object({
    type: z.literal("updateRecord"),
    values: z.record(z.unknown())
  }),
  z.object({
    type: z.literal("notify"),
    title: z.string().trim().min(1).max(160),
    body: z.string().trim().max(1000).optional(),
    recipients: z.array(z.enum(["actor", "recordCreator", "recordUpdater"])).min(1).max(3).default(["actor"])
  })
])

export const createAutomationRuleSchema = z.object({
  name: nameSchema,
  trigger: automationTriggerSchema.default("record.created"),
  conditions: filtersSchema.default({ operator: "and", conditions: [] }),
  actions: z.array(automationActionSchema).min(1).max(5),
  enabled: z.boolean().default(true)
})

export const updateAutomationRuleSchema = z.object({
  name: nameSchema.optional(),
  trigger: automationTriggerSchema.optional(),
  conditions: filtersSchema.optional(),
  actions: z.array(automationActionSchema).min(1).max(5).optional(),
  enabled: z.boolean().optional()
})

export const updateNotificationSchema = z.object({
  read: z.boolean()
})

export const formShareOptionsSchema = z.object({
  enabled: z.boolean().optional(),
  title: z.string().trim().max(120).optional().nullable(),
  description: z.string().trim().max(500).optional().nullable(),
  submitLabel: z.string().trim().max(40).optional().nullable()
})
