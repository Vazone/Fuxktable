import { Prisma } from "@prisma/client"
import { notFound } from "@/server/common/errors"
import { prisma } from "@/server/db/prisma"
import { requirePermission } from "@/server/permissions/policy"
import { createTemplateApp } from "@/server/modules/apps/app.service"
import { withInferredSemantic } from "@/server/modules/fields/field-semantics"

type FieldType = "text" | "longText" | "number" | "singleSelect" | "multiSelect" | "date" | "checkbox"

interface TemplateField {
  name: string
  type: FieldType
  primary?: boolean
  required?: boolean
  config?: Prisma.InputJsonObject
  width?: number
}

interface TemplateRecord {
  values: Record<string, unknown>
}

interface TemplateView {
  name: string
  filter?: {
    field: string
    operator: string
    value?: unknown
  }
  sort?: {
    field: string
    direction: "asc" | "desc"
  }
  hidden?: string[]
}

interface InstalledViewConfig {
  filters: {
    operator: "and" | "or"
    conditions: Array<{ fieldId: string; operator: string; value?: unknown }>
  }
  sorts: Array<{ fieldId: string; direction: "asc" | "desc" }>
  hiddenFieldIds: string[]
  fieldOrder: string[]
  fieldWidths: Record<string, number>
  rowHeight: "medium"
}

interface TemplateTable {
  name: string
  icon: string
  description?: string
  fields: TemplateField[]
  records?: TemplateRecord[]
  views?: TemplateView[]
}

export interface SolutionTemplate {
  id: string
  category: "crm" | "oa" | "erp" | "collaboration"
  name: string
  shortName: string
  description: string
  icon: string
  color: string
  outcomes: string[]
  tables: TemplateTable[]
}

const statusOptions = [
  { id: "todo", label: "待处理", color: "gray" },
  { id: "doing", label: "进行中", color: "sky" },
  { id: "done", label: "已完成", color: "moss" },
  { id: "blocked", label: "受阻", color: "berry" }
]

const approvalOptions = [
  { id: "draft", label: "草稿", color: "gray" },
  { id: "review", label: "审批中", color: "sky" },
  { id: "approved", label: "已通过", color: "moss" },
  { id: "rejected", label: "已驳回", color: "berry" }
]

export const solutionTemplates: SolutionTemplate[] = [
  {
    id: "crm-sales-suite",
    category: "crm",
    name: "CRM 客户增长套件",
    shortName: "CRM",
    description: "客户、商机、跟进记录集中管理，适合销售线索到成交的日常协作。",
    icon: "C",
    color: "berry",
    outcomes: ["沉淀客户资料", "追踪销售阶段", "提醒下次跟进"],
    tables: [
      {
        name: "客户",
        icon: "客",
        fields: [
          { name: "客户名称", type: "text", primary: true, required: true, width: 260 },
          {
            name: "客户阶段",
            type: "singleSelect",
            config: {
              options: [
                { id: "lead", label: "线索", color: "gray" },
                { id: "contacted", label: "已接触", color: "sky" },
                { id: "proposal", label: "方案中", color: "gold" },
                { id: "won", label: "已成交", color: "moss" },
                { id: "lost", label: "已流失", color: "berry" }
              ]
            },
            width: 150
          },
          { name: "客户等级", type: "singleSelect", config: { options: [{ id: "a", label: "A", color: "berry" }, { id: "b", label: "B", color: "gold" }, { id: "c", label: "C", color: "gray" }] }, width: 120 },
          { name: "预计金额", type: "number", width: 140 },
          { name: "下次跟进", type: "date", width: 150 },
          { name: "重点客户", type: "checkbox", width: 120 },
          { name: "备注", type: "longText", width: 260 }
        ],
        views: [
          { name: "全部客户", sort: { field: "下次跟进", direction: "asc" } },
          { name: "重点客户", filter: { field: "重点客户", operator: "equals", value: true } }
        ],
        records: [
          { values: { 客户名称: "华东制造集团", 客户阶段: "proposal", 客户等级: "a", 预计金额: 180000, 下次跟进: "2026-06-10", 重点客户: true, 备注: "需要月底前提交实施方案。" } },
          { values: { 客户名称: "辰星科技", 客户阶段: "contacted", 客户等级: "b", 预计金额: 60000, 下次跟进: "2026-06-14", 重点客户: false, 备注: "关注团队协同和审批效率。" } }
        ]
      },
      {
        name: "商机",
        icon: "机",
        fields: [
          { name: "商机名称", type: "text", primary: true, required: true, width: 260 },
          { name: "客户", type: "text", width: 220 },
          { name: "阶段", type: "singleSelect", config: { options: [{ id: "discover", label: "需求确认", color: "gray" }, { id: "quote", label: "报价", color: "sky" }, { id: "negotiation", label: "谈判", color: "gold" }, { id: "won", label: "赢单", color: "moss" }, { id: "lost", label: "输单", color: "berry" }] }, width: 150 },
          { name: "金额", type: "number", width: 140 },
          { name: "预计成交", type: "date", width: 150 },
          { name: "负责人", type: "text", width: 140 }
        ],
        views: [{ name: "销售管线", sort: { field: "预计成交", direction: "asc" } }],
        records: [{ values: { 商机名称: "OA 流程升级", 客户: "辰星科技", 阶段: "quote", 金额: 60000, 预计成交: "2026-07-05", 负责人: "销售一组" } }]
      },
      {
        name: "跟进记录",
        icon: "跟",
        fields: [
          { name: "跟进主题", type: "text", primary: true, required: true, width: 260 },
          { name: "客户", type: "text", width: 220 },
          { name: "跟进方式", type: "singleSelect", config: { options: [{ id: "call", label: "电话", color: "sky" }, { id: "visit", label: "拜访", color: "moss" }, { id: "online", label: "线上会议", color: "gold" }] }, width: 150 },
          { name: "跟进日期", type: "date", width: 150 },
          { name: "结果", type: "longText", width: 300 }
        ],
        records: [{ values: { 跟进主题: "首次需求沟通", 客户: "辰星科技", 跟进方式: "online", 跟进日期: "2026-06-03", 结果: "确认需要客户台账、审批、项目任务统一。" } }]
      }
    ]
  },
  {
    id: "oa-approval-suite",
    category: "oa",
    name: "OA 审批协同套件",
    shortName: "OA",
    description: "把请假、采购、用印、行政事项统一到可追踪的审批台账。",
    icon: "O",
    color: "sky",
    outcomes: ["统一审批入口", "记录处理状态", "减少口头流转"],
    tables: [
      {
        name: "审批单",
        icon: "审",
        fields: [
          { name: "事项", type: "text", primary: true, required: true, width: 280 },
          { name: "审批类型", type: "singleSelect", config: { options: [{ id: "leave", label: "请假", color: "sky" }, { id: "purchase", label: "采购", color: "gold" }, { id: "seal", label: "用印", color: "berry" }, { id: "admin", label: "行政", color: "gray" }] }, width: 150 },
          { name: "申请人", type: "text", width: 140 },
          { name: "审批状态", type: "singleSelect", config: { options: approvalOptions }, width: 150 },
          { name: "金额", type: "number", width: 120 },
          { name: "截止日期", type: "date", width: 150 },
          { name: "说明", type: "longText", width: 300 }
        ],
        views: [
          { name: "待审批", filter: { field: "审批状态", operator: "equals", value: "review" }, sort: { field: "截止日期", direction: "asc" } },
          { name: "全部审批", sort: { field: "截止日期", direction: "asc" } }
        ],
        records: [
          { values: { 事项: "市场活动物料采购", 审批类型: "purchase", 申请人: "市场部", 审批状态: "review", 金额: 12000, 截止日期: "2026-06-08", 说明: "活动展架、宣传册、伴手礼。" } },
          { values: { 事项: "合同用印申请", 审批类型: "seal", 申请人: "销售部", 审批状态: "draft", 金额: null, 截止日期: "2026-06-06", 说明: "客户合同盖章。" } }
        ]
      },
      {
        name: "制度公告",
        icon: "公",
        fields: [
          { name: "标题", type: "text", primary: true, required: true, width: 280 },
          { name: "分类", type: "singleSelect", config: { options: [{ id: "policy", label: "制度", color: "sky" }, { id: "notice", label: "通知", color: "gold" }, { id: "meeting", label: "会议", color: "moss" }] }, width: 140 },
          { name: "发布日期", type: "date", width: 150 },
          { name: "确认阅读", type: "checkbox", width: 120 },
          { name: "内容摘要", type: "longText", width: 320 }
        ],
        records: [{ values: { 标题: "费用报销规范更新", 分类: "policy", 发布日期: "2026-06-01", 确认阅读: false, 内容摘要: "补充发票、预算归属、审批时限要求。" } }]
      }
    ]
  },
  {
    id: "erp-procurement-inventory-suite",
    category: "erp",
    name: "ERP 采购库存套件",
    shortName: "ERP",
    description: "覆盖物料、采购申请、库存流水，适合小团队先替代繁琐台账。",
    icon: "E",
    color: "gold",
    outcomes: ["管理物料档案", "追踪采购进度", "沉淀库存流水"],
    tables: [
      {
        name: "物料档案",
        icon: "物",
        fields: [
          { name: "物料名称", type: "text", primary: true, required: true, width: 260 },
          { name: "物料编码", type: "text", width: 160 },
          { name: "分类", type: "singleSelect", config: { options: [{ id: "raw", label: "原料", color: "gray" }, { id: "office", label: "办公", color: "sky" }, { id: "device", label: "设备", color: "gold" }] }, width: 140 },
          { name: "安全库存", type: "number", width: 140 },
          { name: "当前库存", type: "number", width: 140 },
          { name: "启用", type: "checkbox", width: 100 }
        ],
        views: [{ name: "库存预警", filter: { field: "当前库存", operator: "lessThan", value: 20 } }],
        records: [
          { values: { 物料名称: "A4 打印纸", 物料编码: "OFF-001", 分类: "office", 安全库存: 20, 当前库存: 12, 启用: true } },
          { values: { 物料名称: "扫码枪", 物料编码: "DEV-018", 分类: "device", 安全库存: 3, 当前库存: 8, 启用: true } }
        ]
      },
      {
        name: "采购申请",
        icon: "采",
        fields: [
          { name: "申请标题", type: "text", primary: true, required: true, width: 280 },
          { name: "物料", type: "text", width: 220 },
          { name: "数量", type: "number", width: 120 },
          { name: "预算金额", type: "number", width: 140 },
          { name: "采购状态", type: "singleSelect", config: { options: statusOptions }, width: 150 },
          { name: "期望到货", type: "date", width: 150 }
        ],
        views: [{ name: "待处理采购", filter: { field: "采购状态", operator: "notEquals", value: "done" }, sort: { field: "期望到货", direction: "asc" } }],
        records: [{ values: { 申请标题: "补充打印纸库存", 物料: "A4 打印纸", 数量: 50, 预算金额: 1250, 采购状态: "doing", 期望到货: "2026-06-12" } }]
      },
      {
        name: "库存流水",
        icon: "库",
        fields: [
          { name: "流水编号", type: "text", primary: true, required: true, width: 180 },
          { name: "物料", type: "text", width: 220 },
          { name: "类型", type: "singleSelect", config: { options: [{ id: "in", label: "入库", color: "moss" }, { id: "out", label: "出库", color: "berry" }, { id: "adjust", label: "调整", color: "gold" }] }, width: 130 },
          { name: "数量", type: "number", width: 120 },
          { name: "发生日期", type: "date", width: 150 },
          { name: "经办人", type: "text", width: 140 }
        ]
      }
    ]
  },
  {
    id: "collaboration-project-suite",
    category: "collaboration",
    name: "项目协同办公套件",
    shortName: "协同",
    description: "把项目、任务、会议纪要放在同一个协作空间，减少跨工具查找。",
    icon: "P",
    color: "moss",
    outcomes: ["明确项目责任", "追踪任务状态", "沉淀会议结论"],
    tables: [
      {
        name: "项目",
        icon: "项",
        fields: [
          { name: "项目名称", type: "text", primary: true, required: true, width: 280 },
          { name: "负责人", type: "text", width: 150 },
          { name: "项目状态", type: "singleSelect", config: { options: statusOptions }, width: 150 },
          { name: "开始日期", type: "date", width: 150 },
          { name: "截止日期", type: "date", width: 150 },
          { name: "项目目标", type: "longText", width: 320 }
        ],
        records: [{ values: { 项目名称: "销售流程提效", 负责人: "运营负责人", 项目状态: "doing", 开始日期: "2026-06-01", 截止日期: "2026-07-15", 项目目标: "统一 CRM、审批、任务协作流程。" } }]
      },
      {
        name: "任务",
        icon: "任",
        fields: [
          { name: "任务名称", type: "text", primary: true, required: true, width: 280 },
          { name: "所属项目", type: "text", width: 220 },
          { name: "负责人", type: "text", width: 150 },
          { name: "状态", type: "singleSelect", config: { options: statusOptions }, width: 150 },
          { name: "优先级", type: "singleSelect", config: { options: [{ id: "low", label: "低", color: "gray" }, { id: "medium", label: "中", color: "gold" }, { id: "high", label: "高", color: "berry" }] }, width: 130 },
          { name: "截止日期", type: "date", width: 150 },
          { name: "完成", type: "checkbox", width: 100 }
        ],
        views: [
          { name: "未完成任务", filter: { field: "完成", operator: "equals", value: false }, sort: { field: "截止日期", direction: "asc" } },
          { name: "全部任务", sort: { field: "截止日期", direction: "asc" } }
        ],
        records: [
          { values: { 任务名称: "梳理客户字段", 所属项目: "销售流程提效", 负责人: "销售运营", 状态: "doing", 优先级: "high", 截止日期: "2026-06-07", 完成: false } },
          { values: { 任务名称: "建立审批样板", 所属项目: "销售流程提效", 负责人: "行政", 状态: "todo", 优先级: "medium", 截止日期: "2026-06-12", 完成: false } }
        ]
      },
      {
        name: "会议纪要",
        icon: "会",
        fields: [
          { name: "会议主题", type: "text", primary: true, required: true, width: 280 },
          { name: "会议日期", type: "date", width: 150 },
          { name: "参会人", type: "text", width: 220 },
          { name: "结论", type: "longText", width: 360 },
          { name: "需跟进", type: "checkbox", width: 110 }
        ],
        records: [{ values: { 会议主题: "流程提效启动会", 会议日期: "2026-06-02", 参会人: "销售、运营、行政", 结论: "先用模板跑 MVP，再补充自动化提醒。", 需跟进: true } }]
      }
    ]
  }
]

export function listSolutionTemplates() {
  return solutionTemplates.map((template) => ({
    id: template.id,
    category: template.category,
    name: template.name,
    shortName: template.shortName,
    description: template.description,
    icon: template.icon,
    color: template.color,
    outcomes: template.outcomes,
    tableCount: template.tables.length
  }))
}

export function getSolutionTemplate(templateId: string) {
  const template = solutionTemplates.find((item) => item.id === templateId)
  if (!template) throw notFound("Solution template not found")
  return template
}

function defaultViewConfig(fields: Array<{ id: string; name: string; width?: number }>): InstalledViewConfig {
  return {
    filters: { operator: "and", conditions: [] },
    sorts: [],
    hiddenFieldIds: [],
    fieldOrder: fields.map((field) => field.id),
    fieldWidths: Object.fromEntries(fields.map((field) => [field.id, field.width ?? 160])),
    rowHeight: "medium"
  }
}

function configuredViewConfig(view: TemplateView, fields: Array<{ id: string; name: string; width?: number }>) {
  const byName = new Map(fields.map((field) => [field.name, field]))
  const config = defaultViewConfig(fields)
  if (view.filter) {
    const field = byName.get(view.filter.field)
    if (field) {
      config.filters = {
        operator: "and",
        conditions: [{ fieldId: field.id, operator: view.filter.operator, value: view.filter.value }]
      }
    }
  }
  if (view.sort) {
    const field = byName.get(view.sort.field)
    if (field) config.sorts = [{ fieldId: field.id, direction: view.sort.direction }]
  }
  if (view.hidden) {
    config.hiddenFieldIds = view.hidden.map((name) => byName.get(name)?.id).filter((id): id is string => Boolean(id))
  }
  return config
}

function recordValuesByFieldId(record: TemplateRecord, fieldByName: Map<string, { id: string }>) {
  const values: Record<string, unknown> = {}
  for (const [fieldName, value] of Object.entries(record.values)) {
    const field = fieldByName.get(fieldName)
    if (field) values[field.id] = value
  }
  return values as Prisma.InputJsonObject
}

export async function installSolutionTemplate(userId: string, workspaceId: string, templateId: string) {
  const template = getSolutionTemplate(templateId)
  await requirePermission(userId, workspaceId, "manage")
  const baseCount = await prisma.base.count({ where: { workspaceId } })

  return prisma.$transaction(async (tx) => {
    const base = await tx.base.create({
      data: {
        workspaceId,
        name: template.name,
        icon: template.icon,
        color: template.color,
        sortOrder: (baseCount + 1) * 1000,
        createdById: userId
      }
    })

    const installedTables = []
    for (const [tableIndex, tableTemplate] of template.tables.entries()) {
      const table = await tx.dataTable.create({
        data: {
          baseId: base.id,
          name: tableTemplate.name,
          icon: tableTemplate.icon,
          description: tableTemplate.description ?? template.description,
          sortOrder: (tableIndex + 1) * 1000,
          createdById: userId
        }
      })

      const createdFields = []
      for (const [fieldIndex, fieldTemplate] of tableTemplate.fields.entries()) {
        const field = await tx.field.create({
          data: {
            tableId: table.id,
            name: fieldTemplate.name,
            type: fieldTemplate.type,
            config: withInferredSemantic(fieldTemplate.name, fieldTemplate.type, fieldTemplate.config ?? {}),
            isPrimary: Boolean(fieldTemplate.primary || fieldIndex === 0),
            isRequired: Boolean(fieldTemplate.required),
            sortOrder: (fieldIndex + 1) * 1000,
            createdById: userId
          }
        })
        createdFields.push({ ...field, width: fieldTemplate.width })
      }

      const fieldByName = new Map(createdFields.map((field) => [field.name, field]))
      const views = tableTemplate.views?.length ? tableTemplate.views : [{ name: "默认视图" }]
      const createdViews = []
      for (const [viewIndex, viewTemplate] of views.entries()) {
        const view = await tx.view.create({
          data: {
            tableId: table.id,
            name: viewTemplate.name,
            type: "grid",
            config: configuredViewConfig(viewTemplate, createdFields) as unknown as Prisma.InputJsonObject,
            sortOrder: (viewIndex + 1) * 1000,
            createdById: userId
          }
        })
        createdViews.push(view)
      }

      const createdRecords = []
      for (const recordTemplate of tableTemplate.records ?? []) {
        const record = await tx.dataRecord.create({
          data: {
            tableId: table.id,
            values: recordValuesByFieldId(recordTemplate, fieldByName),
            createdById: userId,
            updatedById: userId
          }
        })
        createdRecords.push(record)
      }

      installedTables.push({
        ...table,
        fields: createdFields,
        views: createdViews,
        recordCount: createdRecords.length
      })
    }

    const app = await createTemplateApp(tx, {
      userId,
      workspaceId,
      baseId: base.id,
      name: template.shortName,
      icon: template.icon,
      color: template.color,
      description: template.description,
      outcomes: template.outcomes,
      sortOrder: (baseCount + 1) * 1000,
      tables: installedTables.map((table) => ({
        id: table.id,
        name: table.name,
        icon: table.icon,
        views: table.views,
        recordCount: table.recordCount
      }))
    })

    await tx.activity.create({
      data: {
        workspaceId,
        actorId: userId,
        action: "template.installed",
        payload: {
          templateId: template.id,
          baseId: base.id,
          appId: app.id,
          tableCount: installedTables.length
        }
      }
    })

    return {
      template: listSolutionTemplates().find((item) => item.id === template.id),
      app,
      base,
      tables: installedTables
    }
  })
}
