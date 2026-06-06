import fs from "node:fs/promises"
import path from "node:path"
import crypto from "node:crypto"
import type { PutObjectInput, SignedUrlOptions, StoragePort, StoredObject } from "@/server/ports/StoragePort"

export class LocalStorageDriver implements StoragePort {
  private readonly uploadDir: string
  private readonly publicBaseUrl: string

  constructor(options?: { uploadDir?: string; publicBaseUrl?: string }) {
    this.uploadDir = path.resolve(options?.uploadDir ?? process.env.UPLOAD_DIR ?? "./uploads")
    this.publicBaseUrl = options?.publicBaseUrl ?? process.env.PUBLIC_UPLOAD_BASE_URL ?? "/uploads"
  }

  private objectPath(key: string) {
    const target = path.resolve(this.uploadDir, key)
    const relative = path.relative(this.uploadDir, target)
    if (relative.startsWith("..") || path.isAbsolute(relative)) {
      throw new Error("Invalid storage key")
    }
    return target
  }

  async putObject(input: PutObjectInput): Promise<StoredObject> {
    await fs.mkdir(this.uploadDir, { recursive: true })
    const safeName = input.filename.replace(/[^a-zA-Z0-9._-]/g, "_")
    const key = input.key ?? `${crypto.randomUUID()}-${safeName}`
    const target = this.objectPath(key)
    await fs.writeFile(target, input.body)
    return {
      key,
      size: input.body.byteLength,
      url: `${this.publicBaseUrl.replace(/\/$/, "")}/${encodeURIComponent(key)}`,
      driver: "local"
    }
  }

  async getObject(key: string): Promise<Buffer> {
    return fs.readFile(this.objectPath(key))
  }

  async getSignedUrl(key: string, _options?: SignedUrlOptions): Promise<string> {
    return `${this.publicBaseUrl.replace(/\/$/, "")}/${encodeURIComponent(key)}`
  }

  async deleteObject(key: string): Promise<void> {
    try {
      await fs.rm(this.objectPath(key), { force: true })
    } catch (error) {
      if (error instanceof Error && error.message === "Invalid storage key") return
      throw error
    }
  }
}
