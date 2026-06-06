"use client"

import Link from "next/link"
import { useRouter } from "next/navigation"
import { BriefcaseBusiness, LayoutGrid, Plus, Shield, Sparkles, Table2 } from "lucide-react"
import { FormEvent, useEffect, useState } from "react"
import { AppShell } from "@/components/shell/app-shell"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { apiFetch, formatError } from "@/lib/api"
import { workspaceRoleLabel } from "@/lib/role-labels"
import type { Base, SolutionTemplate, User, Workspace } from "@/lib/types"

export default function WorkspaceClient({ workspaceId }: { workspaceId: string }) {
  const router = useRouter()
  const [user, setUser] = useState<User | null>(null)
  const [workspace, setWorkspace] = useState<Workspace | null>(null)
  const [templates, setTemplates] = useState<SolutionTemplate[]>([])
  const [baseName, setBaseName] = useState("")
  const [installingId, setInstallingId] = useState("")
  const [error, setError] = useState("")

  async function load() {
    try {
      const me = await apiFetch<{ user: User }>("/api/auth/me")
      setUser(me.user)
      const [result, templateResult] = await Promise.all([
        apiFetch<{ workspace: Workspace }>(`/api/workspaces/${workspaceId}`),
        apiFetch<{ templates: SolutionTemplate[] }>("/api/templates")
      ])
      setWorkspace(result.workspace)
      setTemplates(templateResult.templates)
    } catch (err) {
      if (err instanceof Error && "status" in err && (err as { status?: number }).status === 401) router.replace("/auth/login")
      setError(formatError(err))
    }
  }

  useEffect(() => {
    void load()
  }, [workspaceId])

  async function createBase(event: FormEvent) {
    event.preventDefault()
    if (!baseName.trim()) return
    try {
      const result = await apiFetch<{ base: Base }>("/api/bases", {
        method: "POST",
        body: JSON.stringify({ workspaceId, name: baseName, icon: baseName.slice(0, 1).toUpperCase(), color: "moss" })
      })
      setBaseName("")
      router.push(`/bases/${result.base.id}`)
    } catch (err) {
      setError(formatError(err))
    }
  }

  async function installTemplate(templateId: string) {
    setInstallingId(templateId)
    setError("")
    try {
      const result = await apiFetch<{ installation: { app?: { id: string }; base: Base } }>(`/api/workspaces/${workspaceId}/templates/${templateId}/install`, {
        method: "POST",
        body: JSON.stringify({})
      })
      await load()
      router.push(result.installation.app?.id ? `/apps/${result.installation.app.id}` : `/bases/${result.installation.base.id}`)
    } catch (err) {
      setError(formatError(err))
    } finally {
      setInstallingId("")
    }
  }

  const colorClass: Record<string, string> = {
    berry: "bg-berry text-white",
    sky: "bg-sky text-white",
    gold: "bg-gold text-white",
    moss: "bg-moss text-white"
  }
  const currentMember = workspace?.members?.find((member) => (member.userId ?? member.user?.id) === user?.id)
  const canManageMembers = currentMember?.role === "owner" || currentMember?.role === "admin"

  return (
    <AppShell user={user}>
      <section className="mx-auto max-w-6xl px-4 py-6">
        <div className="mb-5">
          <Link href="/workspaces" className="text-sm text-moss hover:underline">
            工作区
          </Link>
          <div className="mt-1 flex flex-wrap items-center justify-between gap-3">
            <h1 className="text-2xl font-semibold text-ink">{workspace?.name ?? "工作区"}</h1>
            {canManageMembers ? (
              <Link
                href={`/workspaces/${workspaceId}/permissions`}
                className="inline-flex h-9 items-center justify-center gap-2 rounded-md border border-line bg-white px-3 text-sm font-medium text-ink transition hover:border-moss hover:text-moss"
              >
                <Shield size={16} />
                权限中心
              </Link>
            ) : null}
          </div>
        </div>

        {error ? <p className="mb-4 rounded-md bg-berry/10 px-3 py-2 text-sm text-berry">{error}</p> : null}

        <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
          <div>
            {(workspace?.apps?.length ?? 0) > 0 ? (
              <div className="mb-6">
                <div className="mb-3 flex items-center gap-2">
                  <LayoutGrid size={17} className="text-moss" />
                  <h2 className="font-semibold text-ink">业务应用</h2>
                </div>
                <div className="grid gap-3 md:grid-cols-2">
                  {(workspace?.apps ?? []).map((app) => (
                    <Link key={app.id} href={`/apps/${app.id}`} className="rounded-lg border border-line bg-white p-4 shadow-soft hover:border-moss">
                      <div className="flex items-center gap-3">
                        <span className={`flex size-10 items-center justify-center rounded-md text-sm font-semibold ${colorClass[app.color ?? "moss"] ?? colorClass.moss}`}>
                          {app.icon || app.name.slice(0, 1)}
                        </span>
                        <div className="min-w-0">
                          <h2 className="truncate font-semibold text-ink">{app.name}</h2>
                          <p className="mt-1 truncate text-sm text-ink/55">{app.description ?? "业务应用首页"}</p>
                        </div>
                        <BriefcaseBusiness size={18} className="ml-auto text-gold" />
                      </div>
                    </Link>
                  ))}
                </div>
              </div>
            ) : null}

            <div className="mb-6">
              <div className="mb-3 flex items-center gap-2">
                <Sparkles size={17} className="text-gold" />
                <h2 className="font-semibold text-ink">业务模板</h2>
              </div>
              <div className="grid gap-3 xl:grid-cols-2">
                {templates.map((template) => (
                  <div key={template.id} className="rounded-lg border border-line bg-white p-4 shadow-soft">
                    <div className="mb-3 flex items-start gap-3">
                      <span className={`flex size-10 shrink-0 items-center justify-center rounded-md text-sm font-semibold ${colorClass[template.color] ?? colorClass.moss}`}>
                        {template.icon}
                      </span>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="font-semibold text-ink">{template.name}</h3>
                          <span className="rounded bg-ink/10 px-2 py-0.5 text-xs text-ink/70">{template.shortName}</span>
                        </div>
                        <p className="mt-1 text-sm text-ink/60">{template.description}</p>
                      </div>
                    </div>
                    <div className="mb-3 flex flex-wrap gap-1.5">
                      {template.outcomes.map((outcome) => (
                        <span key={outcome} className="rounded border border-line px-2 py-1 text-xs text-ink/65">
                          {outcome}
                        </span>
                      ))}
                    </div>
                    <Button
                      type="button"
                      className="w-full"
                      variant="secondary"
                      icon={<BriefcaseBusiness size={16} />}
                      disabled={installingId === template.id}
                      onClick={() => installTemplate(template.id)}
                    >
                      {installingId === template.id ? "安装中" : `安装 ${template.tableCount} 张表`}
                    </Button>
                  </div>
                ))}
              </div>
            </div>

            <form onSubmit={createBase} className="mb-4 flex max-w-xl gap-2">
              <Input placeholder="新业务库名称" value={baseName} onChange={(event) => setBaseName(event.target.value)} />
              <Button type="submit" variant="primary" icon={<Plus size={16} />}>
                新建
              </Button>
            </form>

            <div className="grid gap-3 md:grid-cols-2">
              {(workspace?.bases ?? []).map((base) => (
                <Link key={base.id} href={`/bases/${base.id}`} className="rounded-lg border border-line bg-white p-4 shadow-soft hover:border-moss">
                  <div className="flex items-center gap-3">
                    <span className="flex size-10 items-center justify-center rounded-md bg-sky text-sm font-semibold text-white">
                      {base.icon || base.name.slice(0, 1)}
                    </span>
                    <div>
                      <h2 className="font-semibold text-ink">{base.name}</h2>
                      <p className="mt-1 text-sm text-ink/55">{base.tables?.length ?? 0} 张表</p>
                    </div>
                    <Table2 size={18} className="ml-auto text-gold" />
                  </div>
                </Link>
              ))}
            </div>
          </div>

          <aside className="rounded-lg border border-line bg-white p-4 shadow-soft">
            <div className="mb-3 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Shield size={17} className="text-berry" />
                <h2 className="font-semibold">成员</h2>
              </div>
              <span className="text-xs text-ink/45">{workspace?.members?.length ?? 0} 人</span>
            </div>
            <div className="mb-4 space-y-2">
              {(workspace?.members ?? []).map((member) => (
                <div key={member.user?.id ?? member.userId ?? member.role} className="grid grid-cols-[1fr_auto] items-center gap-2 rounded-md border border-line px-3 py-2 text-sm">
                  <span className="min-w-0">
                    <span className="block truncate">{member.user?.name ?? member.user?.email ?? "未命名成员"}</span>
                    {member.user?.email ? <span className="block truncate text-xs text-ink/40">{member.user.email}</span> : null}
                  </span>
                  <span className="text-ink/55">{workspaceRoleLabel(member.role)}</span>
                </div>
              ))}
            </div>
            {canManageMembers ? (
              <Link
                href={`/workspaces/${workspaceId}/permissions`}
                className="inline-flex h-9 w-full items-center justify-center gap-2 rounded-md border border-line bg-white px-3 text-sm font-medium text-ink transition hover:border-moss hover:text-moss"
              >
                <Shield size={16} />
                管理成员和权限
              </Link>
            ) : null}
          </aside>
        </div>
      </section>
    </AppShell>
  )
}
