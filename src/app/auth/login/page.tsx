"use client"

import Link from "next/link"
import { useRouter } from "next/navigation"
import { LogIn } from "lucide-react"
import { FormEvent, useState } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { apiFetch, formatError } from "@/lib/api"
import { APP_NAME } from "@/lib/brand"

export default function LoginPage() {
  const router = useRouter()
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [error, setError] = useState("")
  const [loading, setLoading] = useState(false)

  async function submit(event: FormEvent) {
    event.preventDefault()
    setLoading(true)
    setError("")
    try {
      await apiFetch("/api/auth/login", {
        method: "POST",
        body: JSON.stringify({ email, password })
      })
      router.replace("/workspaces")
    } catch (err) {
      setError(formatError(err))
    } finally {
      setLoading(false)
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-paper px-4">
      <form onSubmit={submit} className="w-full max-w-sm rounded-lg border border-line bg-white p-6 shadow-soft">
        <div className="mb-6">
          <h1 className="text-2xl font-semibold text-ink">登录</h1>
          <p className="mt-1 text-sm text-ink/60">{APP_NAME}</p>
        </div>
        <div className="space-y-3">
          <Input type="email" autoComplete="email" placeholder="邮箱" value={email} onChange={(event) => setEmail(event.target.value)} />
          <Input
            type="password"
            autoComplete="current-password"
            placeholder="密码"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
        </div>
        {error ? <p className="mt-3 rounded-md bg-berry/10 px-3 py-2 text-sm text-berry">{error}</p> : null}
        <Button className="mt-5 w-full" variant="primary" type="submit" disabled={loading} icon={<LogIn size={16} />}>
          {loading ? "登录中" : "登录"}
        </Button>
        <p className="mt-4 text-center text-sm text-ink/60">
          没有账号{" "}
          <Link href="/auth/register" className="font-medium text-moss hover:underline">
            注册
          </Link>
        </p>
      </form>
    </main>
  )
}
