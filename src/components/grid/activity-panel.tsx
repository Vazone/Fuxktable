"use client"

import { History } from "lucide-react"
import type { Activity } from "@/lib/types"

const activityLabels: Record<string, string> = {
  "workspace.created": "创建工作区",
  "member.upserted": "维护成员",
  "member.removed": "移除成员",
  "app.member.upserted": "维护应用成员",
  "app.member.removed": "移除应用成员",
  "app.created": "创建应用",
  "app.access.updated": "更新应用权限",
  "app.block.created": "新增应用区块",
  "app.block.updated": "更新应用区块",
  "app.block.deleted": "删除应用区块",
  "table.member.upserted": "维护表成员",
  "table.member.removed": "移除表成员",
  "base.created": "创建业务库",
  "base.updated": "更新业务库",
  "base.deleted": "删除业务库",
  "table.created": "创建数据表",
  "table.updated": "更新数据表",
  "table.deleted": "删除数据表",
  "field.created": "新增字段",
  "field.updated": "更新字段",
  "field.deleted": "删除字段",
  "record.created": "新增记录",
  "record.updated": "更新记录",
  "record.deleted": "删除记录",
  "record.batch.created": "批量新增记录",
  "record.batch.updated": "批量更新记录",
  "record.batch.deleted": "批量删除记录",
  "comment.created": "新增评论",
  "comment.deleted": "删除评论",
  "automation.created": "新增自动化",
  "automation.updated": "更新自动化",
  "automation.deleted": "删除自动化",
  "automation.run.completed": "自动化运行完成",
  "automation.run.failed": "自动化运行失败",
  "approval.submitted": "提交审批",
  "approval.approved": "审批通过",
  "approval.rejected": "审批驳回",
  "approval.reopened": "重开审批",
  "view.created": "新增视图",
  "view.updated": "更新视图",
  "view.duplicated": "复制视图",
  "view.deleted": "删除视图",
  "import.csv.completed": "CSV 导入完成",
  "import.excel.completed": "Excel 导入完成",
  "template.installed": "安装业务模板"
}

function activityLabel(action: string) {
  return activityLabels[action] ?? action
}

function activityDetail(activity: Activity) {
  const payload = activity.payload ?? {}
  const name = payload.name ?? payload.filename ?? payload.templateId ?? payload.preview
  if (typeof name === "string" && name.trim()) return name
  if (typeof payload.count === "number") return `${payload.count} 条记录`
  if (typeof payload.success === "number") return `成功 ${payload.success} 条`
  if (typeof payload.fieldCount === "number") return `${payload.fieldCount} 个字段`
  return activity.table?.name ?? ""
}

function shortTime(value: string) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ""
  return date.toLocaleString("zh-CN", { month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" })
}

export function ActivityPanel({ activities }: { activities: Activity[] }) {
  return (
    <div className="min-h-0 flex-1 overflow-auto border-t border-line p-3">
      <div className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase text-ink/50">
        <History size={14} />
        操作动态
      </div>
      {activities.length === 0 ? (
        <p className="rounded-md border border-dashed border-line bg-paper px-3 py-4 text-xs text-ink/45">暂无动态</p>
      ) : (
        <div className="space-y-2 pr-1">
          {activities.slice(0, 20).map((activity) => {
            const detail = activityDetail(activity)
            return (
              <article key={activity.id} className="rounded-md border border-line bg-paper px-3 py-2 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-medium text-ink">{activityLabel(activity.action)}</p>
                    {detail ? <p className="mt-0.5 truncate text-ink/55">{detail}</p> : null}
                  </div>
                  <span className="shrink-0 text-ink/40">{shortTime(activity.createdAt)}</span>
                </div>
                <p className="mt-1 truncate text-ink/45">{activity.actor?.name ?? activity.actor?.email ?? "系统"}</p>
              </article>
            )
          })}
        </div>
      )}
    </div>
  )
}
