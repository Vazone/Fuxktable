"use client"

import Link from "next/link"
import { useRouter } from "next/navigation"
import { Plus, Table2 } from "lucide-react"
import { FormEvent, useEffect, useState } from "react"
import { AppShell } from "@/components/shell/app-shell"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { apiFetch, formatError } from "@/lib/api"
import type { Base, Table, User } from "@/lib/types"

export default function BaseClient({ baseId }: { baseId: string }) {
  const router = useRouter()
  const [user, setUser] = useState<User | null>(null)
  const [base, setBase] = useState<Base | null>(null)
  const [tableName, setTableName] = useState("")
  const [error, setError] = useState("")

  async function load() {
    try {
      const me = await apiFetch<{ user: User }>("/api/auth/me")
      setUser(me.user)
      const result = await apiFetch<{ base: Base }>(`/api/bases/${baseId}`)
      setBase(result.base)
    } catch (err) {
      if (err instanceof Error && "status" in err && (err as { status?: number }).status === 401) router.replace("/auth/login")
      setError(formatError(err))
    }
  }

  useEffect(() => {
    void load()
  }, [baseId])

  async function createTable(event: FormEvent) {
    event.preventDefault()
    if (!tableName.trim()) return
    try {
      const result = await apiFetch<{ table: Table }>("/api/tables", {
        method: "POST",
        body: JSON.stringify({ baseId, name: tableName, icon: tableName.slice(0, 1).toUpperCase() })
      })
      const view = result.table.views?.[0]
      router.push(`/tables/${result.table.id}/views/${view?.id ?? "default"}`)
    } catch (err) {
      setError(formatError(err))
    }
  }

  return (
    <AppShell user={user}>
      <section className="mx-auto max-w-6xl px-4 py-6">
        <div className="mb-5">
          <Link href={base?.workspaceId ? `/workspaces/${base.workspaceId}` : "/workspaces"} className="text-sm text-moss hover:underline">
            工作区
          </Link>
          <h1 className="mt-1 text-2xl font-semibold text-ink">{base?.name ?? "业务库"}</h1>
        </div>

        <form onSubmit={createTable} className="mb-5 flex max-w-xl gap-2">
          <Input placeholder="新表名称" value={tableName} onChange={(event) => setTableName(event.target.value)} />
          <Button type="submit" variant="primary" icon={<Plus size={16} />}>
            新建
          </Button>
        </form>

        {error ? <p className="mb-4 rounded-md bg-berry/10 px-3 py-2 text-sm text-berry">{error}</p> : null}

        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {(base?.tables ?? []).map((table) => {
            const viewId = table.views?.[0]?.id
            return (
              <Link
                key={table.id}
                href={viewId ? `/tables/${table.id}/views/${viewId}` : `/bases/${baseId}`}
                className="rounded-lg border border-line bg-white p-4 shadow-soft hover:border-moss"
              >
                <div className="flex items-center gap-3">
                  <span className="flex size-10 items-center justify-center rounded-md bg-gold text-sm font-semibold text-white">
                    {table.icon || table.name.slice(0, 1)}
                  </span>
                  <div>
                    <h2 className="font-semibold text-ink">{table.name}</h2>
                    <p className="mt-1 text-sm text-ink/55">{table.fields?.length ?? 0} 个字段</p>
                  </div>
                  <Table2 size={18} className="ml-auto text-sky" />
                </div>
              </Link>
            )
          })}
        </div>
      </section>
    </AppShell>
  )
}
