"use client"

import Link from "next/link"
import { useRouter } from "next/navigation"
import { Database, Plus, RefreshCw } from "lucide-react"
import { FormEvent, useEffect, useState } from "react"
import { AppShell } from "@/components/shell/app-shell"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { apiFetch, formatError } from "@/lib/api"
import type { User, Workspace } from "@/lib/types"

export default function WorkspacesPage() {
  const router = useRouter()
  const [user, setUser] = useState<User | null>(null)
  const [workspaces, setWorkspaces] = useState<Workspace[]>([])
  const [name, setName] = useState("")
  const [error, setError] = useState("")
  const [loading, setLoading] = useState(true)

  async function load() {
    setLoading(true)
    setError("")
    try {
      const me = await apiFetch<{ user: User }>("/api/auth/me")
      setUser(me.user)
      const result = await apiFetch<{ workspaces: Workspace[] }>("/api/workspaces")
      setWorkspaces(result.workspaces)
    } catch (err) {
      if (err instanceof Error && "status" in err && (err as { status?: number }).status === 401) {
        router.replace("/auth/login")
        return
      }
      setError(formatError(err))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void load()
  }, [])

  async function create(event: FormEvent) {
    event.preventDefault()
    if (!name.trim()) return
    try {
      const result = await apiFetch<{ workspace: Workspace }>("/api/workspaces", {
        method: "POST",
        body: JSON.stringify({ name, icon: name.slice(0, 1).toUpperCase() })
      })
      setName("")
      router.push(`/workspaces/${result.workspace.id}`)
    } catch (err) {
      setError(formatError(err))
    }
  }

  return (
    <AppShell user={user}>
      <section className="mx-auto max-w-6xl px-4 py-6">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold text-ink">工作区</h1>
            <p className="text-sm text-ink/60">选择或新建工作区</p>
          </div>
          <Button title="刷新" variant="ghost" icon={<RefreshCw size={16} />} onClick={load} />
        </div>

        <form onSubmit={create} className="mb-6 flex max-w-lg gap-2">
          <Input placeholder="新工作区名称" value={name} onChange={(event) => setName(event.target.value)} />
          <Button type="submit" variant="primary" icon={<Plus size={16} />}>
            新建
          </Button>
        </form>

        {error ? <p className="mb-4 rounded-md bg-berry/10 px-3 py-2 text-sm text-berry">{error}</p> : null}
        {loading ? <p className="text-sm text-ink/60">加载中</p> : null}

        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {workspaces.map((workspace) => (
            <Link
              key={workspace.id}
              href={`/workspaces/${workspace.id}`}
              className="rounded-lg border border-line bg-white p-4 shadow-soft transition hover:border-moss"
            >
              <div className="flex items-start justify-between gap-4">
                <div className="flex items-center gap-3">
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-md bg-moss text-sm font-semibold text-white">
                    {workspace.icon || workspace.name.slice(0, 1)}
                  </span>
                  <div>
                    <h2 className="font-semibold text-ink">{workspace.name}</h2>
                    <p className="mt-1 text-sm text-ink/55">{workspace.bases?.length ?? 0} 个业务库</p>
                  </div>
                </div>
                <Database size={18} className="text-gold" />
              </div>
            </Link>
          ))}
        </div>
      </section>
    </AppShell>
  )
}
