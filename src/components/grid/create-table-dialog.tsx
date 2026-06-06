"use client"

import { Table2 } from "lucide-react"
import type { FormEvent } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"

export function CreateTableDialog({
  tableName,
  onTableNameChange,
  onSubmit,
  onClose
}: {
  tableName: string
  onTableNameChange: (value: string) => void
  onSubmit: (event: FormEvent<HTMLFormElement>) => void
  onClose: () => void
}) {
  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-ink/30 p-4">
      <form onSubmit={onSubmit} className="w-full max-w-md rounded-lg border border-line bg-white p-5 shadow-soft">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="font-semibold">新表</h2>
          <Button variant="ghost" type="button" onClick={onClose}>
            关闭
          </Button>
        </div>
        <div className="flex gap-2">
          <Input placeholder="表名" value={tableName} onChange={(event) => onTableNameChange(event.target.value)} />
          <Button type="submit" variant="primary" icon={<Table2 size={16} />}>
            创建
          </Button>
        </div>
      </form>
    </div>
  )
}
