"use client"

import { FormEvent, useMemo, useState } from "react"
import { CheckCircle2, Play, Trash2, X, Zap } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input, Select, Textarea } from "@/components/ui/input"
import type { AutomationAction, AutomationRule, AutomationTrigger, Field, ViewConfig } from "@/lib/types"

export interface AutomationCreateInput {
  name: string
  trigger: AutomationTrigger
  conditions: NonNullable<ViewConfig["filters"]>
  actions: AutomationAction[]
  enabled: boolean
}

const triggers: Array<{ value: AutomationTrigger; label: string }> = [
  { value: "record.created", label: "记录新增" },
  { value: "record.updated", label: "记录更新" }
]

const operators = [
  { value: "equals", label: "等于" },
  { value: "notEquals", label: "不等于" },
  { value: "contains", label: "包含" },
  { value: "isEmpty", label: "为空" },
  { value: "isNotEmpty", label: "不为空" },
  { value: "greaterThan", label: "大于" },
  { value: "lessThan", label: "小于" },
  { value: "before", label: "早于" },
  { value: "after", label: "晚于" }
]

function inputValue(value: unknown) {
  if (value === null || value === undefined) return ""
  if (typeof value === "boolean") return value ? "true" : "false"
  if (Array.isArray(value)) return value.join(",")
  return String(value)
}

function coerceValue(field: Field | undefined, raw: string) {
  if (!field) return raw
  if (field.type === "checkbox") return raw === "true"
  if (field.type === "number") return raw === "" ? null : Number(raw)
  if (field.type === "multiSelect" || field.type === "user" || field.type === "attachment") {
    return raw
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean)
  }
  return raw === "" ? null : raw
}

function actionLabel(action: AutomationAction, fields: Field[]) {
  if (action.type === "addComment") return "新增评论"
  if (action.type === "notify") return "发送通知"
  const ids = Object.keys(action.values)
  const names = ids.map((id) => fields.find((field) => field.id === id)?.name ?? id)
  return `更新字段：${names.join(", ")}`
}

function conditionLabel(rule: AutomationRule, fields: Field[]) {
  const conditions = rule.conditions?.conditions ?? []
  if (conditions.length === 0) return "无条件"
  return conditions
    .map((condition) => {
      const field = fields.find((item) => item.id === condition.fieldId)
      const operator = operators.find((item) => item.value === condition.operator)?.label ?? condition.operator
      return `${field?.name ?? condition.fieldId} ${operator} ${inputValue(condition.value)}`
    })
    .join(" 且 ")
}

function lastRunLabel(rule: AutomationRule) {
  const run = rule.runs?.[0]
  if (!run) return "暂无运行"
  const date = new Date(run.createdAt)
  const time = Number.isNaN(date.getTime()) ? "" : date.toLocaleString("zh-CN", { month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" })
  return run.status === "success" ? `上次成功 ${time}` : `上次失败 ${time}`
}

export function AutomationPanel({
  fields,
  rules,
  busy,
  onCreate,
  onToggle,
  onDelete,
  onClose
}: {
  fields: Field[]
  rules: AutomationRule[]
  busy: boolean
  onCreate: (input: AutomationCreateInput) => Promise<void>
  onToggle: (rule: AutomationRule) => Promise<void>
  onDelete: (rule: AutomationRule) => Promise<void>
  onClose: () => void
}) {
  const firstSelect = useMemo(() => fields.find((field) => field.type === "singleSelect"), [fields])
  const firstField = fields[0]
  const [name, setName] = useState("新记录提醒")
  const [trigger, setTrigger] = useState<AutomationTrigger>("record.created")
  const [conditionFieldId, setConditionFieldId] = useState(firstSelect?.id ?? "")
  const [conditionOperator, setConditionOperator] = useState("equals")
  const [conditionValue, setConditionValue] = useState(firstSelect?.config.options?.[0]?.id ?? "")
  const [actionType, setActionType] = useState<"addComment" | "updateRecord" | "notify">("addComment")
  const [commentBody, setCommentBody] = useState("自动提醒：{{名称}} 需要处理")
  const [notifyTitle, setNotifyTitle] = useState("流程提醒：{{名称}}")
  const [notifyBody, setNotifyBody] = useState("请处理 {{tableName}} 中的记录。")
  const [targetFieldId, setTargetFieldId] = useState(firstField?.id ?? "")
  const [targetValue, setTargetValue] = useState("")

  const conditionField = fields.find((field) => field.id === conditionFieldId)
  const targetField = fields.find((field) => field.id === targetFieldId)
  const conditionNeedsValue = !["isEmpty", "isNotEmpty"].includes(conditionOperator)

  async function submit(event: FormEvent) {
    event.preventDefault()
    const conditions =
      conditionFieldId && conditionField
        ? {
            operator: "and" as const,
            conditions: [
              {
                fieldId: conditionFieldId,
                operator: conditionOperator,
                value: conditionNeedsValue ? coerceValue(conditionField, conditionValue) : undefined
              }
            ]
          }
        : { operator: "and" as const, conditions: [] }
    const actions: AutomationAction[] =
      actionType === "addComment"
        ? [{ type: "addComment", body: commentBody }]
        : actionType === "notify"
          ? [{ type: "notify", title: notifyTitle, body: notifyBody, recipients: ["actor"] }]
          : targetFieldId
            ? [{ type: "updateRecord", values: { [targetFieldId]: coerceValue(targetField, targetValue) } }]
            : []
    await onCreate({ name, trigger, conditions, actions, enabled: true })
    setName("")
  }

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-ink/30 p-4">
      <div className="flex max-h-[88vh] w-full max-w-5xl flex-col overflow-hidden rounded-lg border border-line bg-white shadow-soft">
        <header className="flex min-h-14 items-center justify-between gap-3 border-b border-line px-4">
          <div className="min-w-0">
            <h2 className="flex items-center gap-2 truncate font-semibold text-ink">
              <Zap size={16} className="text-gold" />
              自动化
            </h2>
          </div>
          <Button title="关闭" variant="ghost" icon={<X size={16} />} onClick={onClose} />
        </header>

        <div className="grid min-h-0 flex-1 gap-0 overflow-auto md:grid-cols-[1fr_360px]">
          <section className="min-h-0 overflow-auto p-4">
            {rules.length === 0 ? (
              <p className="rounded-md border border-dashed border-line bg-paper px-3 py-8 text-center text-sm text-ink/45">暂无自动化规则</p>
            ) : (
              <div className="space-y-2">
                {rules.map((rule) => (
                  <article key={rule.id} className="rounded-md border border-line bg-paper px-3 py-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="truncate text-sm font-semibold text-ink">{rule.name}</h3>
                          <span className={`rounded px-1.5 py-0.5 text-[11px] ${rule.enabled ? "bg-moss/10 text-moss" : "bg-ink/10 text-ink/45"}`}>
                            {rule.enabled ? "启用" : "停用"}
                          </span>
                          <span className="rounded bg-sky/10 px-1.5 py-0.5 text-[11px] text-sky">
                            {triggers.find((item) => item.value === rule.trigger)?.label ?? rule.trigger}
                          </span>
                        </div>
                        <p className="mt-2 truncate text-xs text-ink/55">{conditionLabel(rule, fields)}</p>
                        <p className="mt-1 truncate text-xs text-ink/45">{rule.actions.map((action) => actionLabel(action, fields)).join(" / ")}</p>
                        <p className={`mt-2 text-xs ${rule.runs?.[0]?.status === "failed" ? "text-berry" : "text-ink/40"}`}>{lastRunLabel(rule)}</p>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        <Button
                          title={rule.enabled ? "停用" : "启用"}
                          variant="ghost"
                          icon={rule.enabled ? <CheckCircle2 size={15} /> : <Play size={15} />}
                          onClick={() => onToggle(rule)}
                          disabled={busy}
                        />
                        <Button title="删除" variant="ghost" icon={<Trash2 size={15} />} onClick={() => onDelete(rule)} disabled={busy} />
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>

          <form onSubmit={submit} className="border-t border-line bg-[#f8f7f3] p-4 md:border-l md:border-t-0">
            <div className="mb-3 text-xs font-semibold uppercase text-ink/50">新规则</div>
            <div className="space-y-3">
              <Input placeholder="规则名称" value={name} onChange={(event) => setName(event.target.value)} />
              <Select value={trigger} onChange={(event) => setTrigger(event.target.value as AutomationTrigger)}>
                {triggers.map((item) => (
                  <option key={item.value} value={item.value}>
                    {item.label}
                  </option>
                ))}
              </Select>

              <div className="grid gap-2">
                <Select
                  value={conditionFieldId}
                  onChange={(event) => {
                    const field = fields.find((item) => item.id === event.target.value)
                    setConditionFieldId(event.target.value)
                    setConditionValue(inputValue(field?.config.options?.[0]?.id))
                  }}
                >
                  <option value="">无条件</option>
                  {fields.map((field) => (
                    <option key={field.id} value={field.id}>
                      {field.name}
                    </option>
                  ))}
                </Select>
                <div className="grid grid-cols-[118px_1fr] gap-2">
                  <Select value={conditionOperator} disabled={!conditionFieldId} onChange={(event) => setConditionOperator(event.target.value)}>
                    {operators.map((item) => (
                      <option key={item.value} value={item.value}>
                        {item.label}
                      </option>
                    ))}
                  </Select>
                  {conditionField?.type === "checkbox" ? (
                    <Select value={conditionValue} disabled={!conditionFieldId || !conditionNeedsValue} onChange={(event) => setConditionValue(event.target.value)}>
                      <option value="true">是</option>
                      <option value="false">否</option>
                    </Select>
                  ) : conditionField?.type === "singleSelect" ? (
                    <Select value={conditionValue} disabled={!conditionFieldId || !conditionNeedsValue} onChange={(event) => setConditionValue(event.target.value)}>
                      {(conditionField.config.options ?? []).map((option) => (
                        <option key={option.id} value={option.id}>
                          {option.label}
                        </option>
                      ))}
                    </Select>
                  ) : (
                    <Input value={conditionValue} disabled={!conditionFieldId || !conditionNeedsValue} onChange={(event) => setConditionValue(event.target.value)} placeholder="条件值" />
                  )}
                </div>
              </div>

              <Select value={actionType} onChange={(event) => setActionType(event.target.value as "addComment" | "updateRecord" | "notify")}>
                <option value="addComment">新增评论</option>
                <option value="notify">发送通知</option>
                <option value="updateRecord">更新字段</option>
              </Select>

              {actionType === "addComment" ? (
                <Textarea value={commentBody} onChange={(event) => setCommentBody(event.target.value)} placeholder="评论内容，可使用 {{字段名}}" />
              ) : actionType === "notify" ? (
                <div className="grid gap-2">
                  <Input value={notifyTitle} onChange={(event) => setNotifyTitle(event.target.value)} placeholder="通知标题，可使用 {{字段名}}" />
                  <Textarea value={notifyBody} onChange={(event) => setNotifyBody(event.target.value)} placeholder="通知内容，可使用 {{字段名}}" />
                </div>
              ) : (
                <div className="grid gap-2">
                  <Select value={targetFieldId} onChange={(event) => setTargetFieldId(event.target.value)}>
                    {fields.map((field) => (
                      <option key={field.id} value={field.id}>
                        {field.name}
                      </option>
                    ))}
                  </Select>
                  {targetField?.type === "checkbox" ? (
                    <Select value={targetValue} onChange={(event) => setTargetValue(event.target.value)}>
                      <option value="true">是</option>
                      <option value="false">否</option>
                    </Select>
                  ) : targetField?.type === "singleSelect" ? (
                    <Select value={targetValue} onChange={(event) => setTargetValue(event.target.value)}>
                      <option value="">清空字段</option>
                      {(targetField.config.options ?? []).map((option) => (
                        <option key={option.id} value={option.id}>
                          {option.label}
                        </option>
                      ))}
                    </Select>
                  ) : (
                    <Input value={targetValue} onChange={(event) => setTargetValue(event.target.value)} placeholder="新值" />
                  )}
                </div>
              )}

              <Button type="submit" variant="primary" icon={<Zap size={16} />} disabled={busy || !name.trim()}>
                创建规则
              </Button>
            </div>
          </form>
        </div>
      </div>
    </div>
  )
}
