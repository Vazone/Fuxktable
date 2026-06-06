import { describe, expect, it } from "vitest"
import { NoopCache } from "@/server/adapters/cache/noop-cache"
import { InMemoryCache } from "@/server/adapters/cache/in-memory-cache"

describe("cache adapters", () => {
  it("noop cache never returns values", async () => {
    const cache = new NoopCache()
    await cache.set("a", 1)
    await expect(cache.get("a")).resolves.toBeNull()
  })

  it("in-memory cache stores and deletes values", async () => {
    const cache = new InMemoryCache()
    await cache.set("a", { ok: true })
    await expect(cache.get("a")).resolves.toEqual({ ok: true })
    await cache.delete("a")
    await expect(cache.get("a")).resolves.toBeNull()
  })
})
