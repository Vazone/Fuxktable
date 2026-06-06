"use client"

import { Upload } from "lucide-react"
import { useState, type FormEvent } from "react"
import { Button } from "@/components/ui/button"
import { Input, Textarea } from "@/components/ui/input"

export function ImportDialog({
  csvText,
  busy,
  onCsvTextChange,
  onSubmit,
  onClose
}: {
  csvText: string
  busy: boolean
  onCsvTextChange: (value: string) => void
  onSubmit: (event: FormEvent<HTMLFormElement>) => void
  onClose: () => void
}) {
  const [hasFile, setHasFile] = useState(false)
  const canSubmit = Boolean(csvText.trim() || hasFile)

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-ink/30 p-4">
      <form onSubmit={onSubmit} className="w-full max-w-2xl rounded-lg border border-line bg-white p-5 shadow-soft">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="font-semibold">Excel / CSV 导入</h2>
          <Button variant="ghost" type="button" onClick={onClose}>
            关闭
          </Button>
        </div>
        <Input
          name="importFile"
          type="file"
          accept=".xlsx,.xls,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"
          onChange={(event) => setHasFile(Boolean(event.target.files?.[0]))}
        />
        <p className="mt-2 text-xs text-ink/45">选择 Excel/CSV 文件，或在下方粘贴 CSV 内容。</p>
        <Textarea
          className="mt-3"
          name="csvText"
          value={csvText}
          onChange={(event) => onCsvTextChange(event.target.value)}
          placeholder="名称,状态&#10;任务 A,待处理"
        />
        <Button className="mt-4" type="submit" variant="primary" icon={<Upload size={16} />} disabled={busy || !canSubmit}>
          {busy ? "导入中" : "导入"}
        </Button>
      </form>
    </div>
  )
}
