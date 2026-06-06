export function viewTypeLabel(type?: string) {
  if (type === "kanban") return "看板"
  if (type === "calendar") return "日历"
  if (type === "gantt") return "甘特"
  if (type === "dashboard") return "仪表盘"
  if (type === "form") return "表单"
  return "表格"
}
