import type { RecordOption } from "@/lib/types"

export function relationOptionLabel(options: RecordOption[], id: string) {
  return options.find((option) => option.id === id)?.label ?? `记录 ${id.slice(0, 8)}`
}
