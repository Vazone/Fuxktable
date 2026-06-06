"use client"

import Link from "next/link"
import { Copy, ExternalLink, Share2, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import type { FormShare } from "@/lib/types"

export function FormShareDialog({
  share,
  url,
  busy,
  onCopy,
  onToggle,
  onClose
}: {
  share: FormShare
  url: string
  busy: boolean
  onCopy: () => void
  onToggle: () => void
  onClose: () => void
}) {
  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-ink/30 p-4">
      <div className="w-full max-w-xl rounded-lg border border-line bg-white p-5 shadow-soft">
        <div className="mb-4 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="flex items-center gap-2 truncate font-semibold text-ink">
              <Share2 size={16} className="text-sky" />
              分享表单
            </h2>
            <p className="mt-1 text-xs text-ink/45">{share.enabled ? "公开链接已启用" : "公开链接已停用"}</p>
          </div>
          <Button title="关闭" variant="ghost" icon={<X size={16} />} onClick={onClose} />
        </div>
        <div className="space-y-3">
          <Input readOnly value={url} />
          <div className="flex flex-wrap gap-2">
            <Button icon={<Copy size={16} />} onClick={onCopy} disabled={!share.enabled}>
              复制
            </Button>
            <Link href={url} target="_blank" className="inline-flex h-9 items-center justify-center gap-2 rounded-md border border-line bg-white px-3 text-sm font-medium text-ink transition hover:border-moss hover:text-moss">
              <ExternalLink size={16} />
              打开
            </Link>
            <Button variant={share.enabled ? "danger" : "primary"} onClick={onToggle} disabled={busy}>
              {share.enabled ? "停用" : "启用"}
            </Button>
          </div>
          <p className="rounded-md bg-paper px-3 py-2 text-xs leading-5 text-ink/55">外部填写人无需登录，提交后会写入当前多维表，并触发表单提交通知与自动化规则。</p>
        </div>
      </div>
    </div>
  )
}
