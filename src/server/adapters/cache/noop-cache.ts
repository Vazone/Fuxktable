import type { CachePort } from "@/server/ports/CachePort"

export class NoopCache implements CachePort {
  async get<T>(_key: string): Promise<T | null> {
    return null
  }

  async set<T>(_key: string, _value: T, _ttlSeconds?: number): Promise<void> {}

  async delete(_key: string): Promise<void> {}

  async deleteByPrefix(_prefix: string): Promise<void> {}
}
