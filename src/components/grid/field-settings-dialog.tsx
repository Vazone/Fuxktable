"use client"

import { EyeOff, Plus, Trash2 } from "lucide-react"
import type { FormEvent } from "react"
import { Button } from "@/components/ui/button"
import { Input, Select } from "@/components/ui/input"
import type { Field, Table, ViewConfig } from "@/lib/types"
import { fieldTypes, fieldWidth, semantic, semanticRoleLabel, typeLabels } from "@/components/grid/grid-field-utils"
import type { FieldDraft } from "@/components/grid/use-grid-field-actions"

interface FieldSettingsDialogProps {
  fields: Field[]
  baseTables: Table[]
  config: ViewConfig
  newField: FieldDraft
  onNewFieldChange: (field: FieldDraft) => void
  onCreateField: (event: FormEvent<HTMLFormElement>) => void
  onUpdateFieldSettings: (field: Field, input: { name?: string; visibility?: "workspace" | "private"; isRequired?: boolean; sortOrder?: number }) => void
  onUpdateFieldWidth: (field: Field, width: number, persist?: boolean) => void
  onToggleFieldHidden: (field: Field, hidden: boolean) => void
  onDeleteField: (field: Field) => void
  onClose: () => void
}

export function FieldSettingsDialog({
  fields,
  baseTables,
  config,
  newField,
  onNewFieldChange,
  onCreateField,
  onUpdateFieldSettings,
  onUpdateFieldWidth,
  onToggleFieldHidden,
  onDeleteField,
  onClose
}: FieldSettingsDialogProps) {
  const relationFields = fields.filter((field) => field.type === "linkRecord")
  const selectedRelationField = relationFields.find((field) => field.id === newField.relationFieldId) ?? relationFields[0]
  const selectedLookupTable = baseTables.find((table) => table.id === selectedRelationField?.config.linkedTableId)
  const lookupTargetFields = (selectedLookupTable?.fields ?? []).filter((field) => field.type !== "lookup" && field.type !== "rollup" && field.type !== "formula")
  const rollupFunction = newField.rollupFunction ?? "count"
  const rollupNeedsNumber = rollupFunction === "sum" || rollupFunction === "avg" || rollupFunction === "min" || rollupFunction === "max"
  const rollupTargetFields = lookupTargetFields.filter((field) => !rollupNeedsNumber || field.type === "number")
  const rollupFunctionLabels: Array<{ value: NonNullable<FieldDraft["rollupFunction"]>; label: string }> = [
    { value: "count", label: "计数" },
    { value: "countValues", label: "非空计数" },
    { value: "sum", label: "求和" },
    { value: "avg", label: "平均值" },
    { value: "min", label: "最小值" },
    { value: "max", label: "最大值" }
  ]

  function lookupDraftForRelation(relationFieldId?: string) {
    const relation = relationFields.find((field) => field.id === relationFieldId) ?? relationFields[0]
    const table = baseTables.find((item) => item.id === relation?.config.linkedTableId)
    const target = table?.fields?.find((field) => field.type !== "lookup")
    return {
      relationFieldId: relation?.id ?? "",
      lookupFieldId: target?.id ?? ""
    }
  }

  function rollupDraftForRelation(relationFieldId?: string, functionName: FieldDraft["rollupFunction"] = rollupFunction) {
    const relation = relationFields.find((field) => field.id === relationFieldId) ?? relationFields[0]
    const table = baseTables.find((item) => item.id === relation?.config.linkedTableId)
    const needsNumber = functionName === "sum" || functionName === "avg" || functionName === "min" || functionName === "max"
    const target = table?.fields?.find((field) => field.type !== "lookup" && field.type !== "rollup" && (!needsNumber || field.type === "number"))
    return {
      relationFieldId: relation?.id ?? "",
      rollupFieldId: functionName === "count" ? "" : target?.id ?? ""
    }
  }

  function defaultFormulaExpression() {
    const numbers = fields.filter((field) => field.type === "number").slice(0, 2)
    if (numbers.length >= 2) return `{${numbers[0].name}} * {${numbers[1].name}}`
    if (numbers.length === 1) return `{${numbers[0].name}}`
    return "1 + 1"
  }

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-ink/30 p-4">
      <div className="w-full max-w-5xl rounded-lg border border-line bg-white p-5 shadow-soft">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="font-semibold">字段</h2>
          <Button variant="ghost" onClick={onClose}>
            关闭
          </Button>
        </div>
        <form onSubmit={onCreateField} className="mb-4 grid gap-2 md:grid-cols-[1fr_150px_1fr_auto]">
          <Input placeholder="字段名" value={newField.name} onChange={(event) => onNewFieldChange({ ...newField, name: event.target.value })} />
          <Select
            value={newField.type}
            onChange={(event) =>
              onNewFieldChange({
                ...newField,
                type: event.target.value,
                linkedTableId: event.target.value === "linkRecord" ? newField.linkedTableId || baseTables[0]?.id : newField.linkedTableId,
                ...(event.target.value === "lookup" ? lookupDraftForRelation(newField.relationFieldId) : {}),
                ...(event.target.value === "rollup" ? { rollupFunction: rollupFunction, ...rollupDraftForRelation(newField.relationFieldId) } : {}),
                ...(event.target.value === "formula" ? { formulaExpression: newField.formulaExpression || defaultFormulaExpression() } : {})
              })
            }
          >
            {fieldTypes.map((type) => (
              <option key={type.value} value={type.value}>
                {type.label}
              </option>
            ))}
          </Select>
          {newField.type === "linkRecord" ? (
            <Select value={newField.linkedTableId ?? baseTables[0]?.id ?? ""} onChange={(event) => onNewFieldChange({ ...newField, linkedTableId: event.target.value })}>
              {baseTables.map((table) => (
                <option key={table.id} value={table.id}>
                  {table.name}
                </option>
              ))}
            </Select>
          ) : newField.type === "lookup" ? (
            <div className="grid grid-cols-2 gap-2">
              <Select
                value={selectedRelationField?.id ?? ""}
                disabled={relationFields.length === 0}
                onChange={(event) =>
                  onNewFieldChange({
                    ...newField,
                    ...lookupDraftForRelation(event.target.value)
                  })
                }
              >
                {relationFields.length === 0 ? <option value="">先添加关联字段</option> : null}
                {relationFields.map((field) => (
                  <option key={field.id} value={field.id}>
                    {field.name}
                  </option>
                ))}
              </Select>
              <Select
                value={newField.lookupFieldId || lookupTargetFields[0]?.id || ""}
                disabled={lookupTargetFields.length === 0}
                onChange={(event) => onNewFieldChange({ ...newField, lookupFieldId: event.target.value })}
              >
                {lookupTargetFields.length === 0 ? <option value="">无可查找字段</option> : null}
                {lookupTargetFields.map((field) => (
                  <option key={field.id} value={field.id}>
                    {selectedLookupTable?.name ?? "关联表"} · {field.name}
                  </option>
                ))}
              </Select>
            </div>
          ) : newField.type === "rollup" ? (
            <div className="grid grid-cols-3 gap-2">
              <Select
                value={selectedRelationField?.id ?? ""}
                disabled={relationFields.length === 0}
                onChange={(event) =>
                  onNewFieldChange({
                    ...newField,
                    ...rollupDraftForRelation(event.target.value)
                  })
                }
              >
                {relationFields.length === 0 ? <option value="">先添加关联字段</option> : null}
                {relationFields.map((field) => (
                  <option key={field.id} value={field.id}>
                    {field.name}
                  </option>
                ))}
              </Select>
              <Select
                value={rollupFunction}
                onChange={(event) => {
                  const nextFunction = event.target.value as NonNullable<FieldDraft["rollupFunction"]>
                  onNewFieldChange({
                    ...newField,
                    rollupFunction: nextFunction,
                    ...rollupDraftForRelation(newField.relationFieldId, nextFunction)
                  })
                }}
              >
                {rollupFunctionLabels.map((item) => (
                  <option key={item.value} value={item.value}>
                    {item.label}
                  </option>
                ))}
              </Select>
              <Select
                value={rollupFunction === "count" ? "" : newField.rollupFieldId || rollupTargetFields[0]?.id || ""}
                disabled={rollupFunction === "count" || rollupTargetFields.length === 0}
                onChange={(event) => onNewFieldChange({ ...newField, rollupFieldId: event.target.value })}
              >
                {rollupFunction === "count" ? <option value="">关联记录数</option> : null}
                {rollupFunction !== "count" && rollupTargetFields.length === 0 ? <option value="">无可汇总字段</option> : null}
                {rollupFunction !== "count"
                  ? rollupTargetFields.map((field) => (
                      <option key={field.id} value={field.id}>
                        {selectedLookupTable?.name ?? "关联表"} · {field.name}
                      </option>
                    ))
                  : null}
              </Select>
            </div>
          ) : newField.type === "formula" ? (
            <Input
              placeholder="公式，如 ROUND({数量} * {单价}, 2)"
              value={newField.formulaExpression ?? ""}
              onChange={(event) => onNewFieldChange({ ...newField, formulaExpression: event.target.value })}
            />
          ) : (
            <Input
              placeholder="选项"
              value={newField.options}
              disabled={newField.type !== "singleSelect" && newField.type !== "multiSelect"}
              onChange={(event) => onNewFieldChange({ ...newField, options: event.target.value })}
            />
          )}
          <Button type="submit" variant="primary" icon={<Plus size={16} />}>
            添加
          </Button>
        </form>
        <div className="max-h-96 overflow-auto">
          {fields.map((field) => {
            const hidden = config.hiddenFieldIds?.includes(field.id) ?? false
            const meta = semantic(field)
            return (
              <div key={field.id} className="grid grid-cols-[minmax(140px,1fr)_74px_96px_74px_112px_78px_84px_82px] items-center gap-2 border-t border-line py-2 text-sm">
                <Input
                  aria-label={`${field.name} 字段名`}
                  defaultValue={field.name}
                  onBlur={(event) => {
                    const name = event.currentTarget.value.trim()
                    if (!name) {
                      event.currentTarget.value = field.name
                      return
                    }
                    if (name !== field.name) onUpdateFieldSettings(field, { name })
                  }}
                />
                <span className="text-ink/55">{typeLabels[field.type] ?? field.type}</span>
                <span className="truncate text-ink/55">
                  {field.type === "linkRecord"
                    ? baseTables.find((table) => table.id === field.config.linkedTableId)?.name ?? "关联记录"
                    : field.type === "lookup"
                      ? `${fields.find((item) => item.id === field.config.relationFieldId)?.name ?? "关联"} · ${baseTables
                          .flatMap((table) => table.fields ?? [])
                          .find((item) => item.id === field.config.lookupFieldId)?.name ?? "字段"}`
                      : field.type === "rollup"
                        ? `${fields.find((item) => item.id === field.config.relationFieldId)?.name ?? "关联"} · ${
                            rollupFunctionLabels.find((item) => item.value === field.config.rollupFunction)?.label ?? "计数"
                          }`
                      : field.type === "formula"
                        ? field.config.formulaExpression ?? "公式"
                      : semanticRoleLabel(meta.role) || "-"}
                </span>
                <span className="text-xs text-ink/55">{field.isPrimary ? "主字段" : "普通字段"}</span>
                <Select
                  value={field.visibility ?? "workspace"}
                  onChange={(event) => onUpdateFieldSettings(field, { visibility: event.target.value as "workspace" | "private" })}
                >
                  <option value="workspace">工作区</option>
                  <option value="private">管理者</option>
                </Select>
                <label className="flex items-center gap-2 text-xs text-ink/65">
                  <input type="checkbox" checked={field.isRequired} onChange={(event) => onUpdateFieldSettings(field, { isRequired: event.target.checked })} />
                  必填
                </label>
                <Input
                  type="number"
                  min={60}
                  max={800}
                  value={fieldWidth(field, config)}
                  onChange={(event) => onUpdateFieldWidth(field, Number(event.target.value))}
                  onBlur={(event) => onUpdateFieldWidth(field, Number(event.target.value), true)}
                />
                <div className="flex items-center gap-1">
                  <Button
                    title={hidden ? "显示" : "隐藏"}
                    variant={hidden ? "secondary" : "ghost"}
                    className="w-9 px-0"
                    icon={<EyeOff size={15} />}
                    onClick={() => onToggleFieldHidden(field, hidden)}
                  />
                  <Button
                    title={field.isPrimary ? "主字段不能删除" : "删除字段"}
                    variant="ghost"
                    className="w-9 px-0"
                    icon={<Trash2 size={15} />}
                    disabled={field.isPrimary}
                    onClick={() => onDeleteField(field)}
                  />
                </div>
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}
