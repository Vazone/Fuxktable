/* global console, process */

import { spawn } from "node:child_process"
import fs from "node:fs/promises"
import path from "node:path"
import { fileURLToPath } from "node:url"

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const standaloneDir = path.join(projectRoot, ".next", "standalone")
const serverFile = path.join(standaloneDir, "server.js")
const runtimeRoot = path.join(projectRoot, ".runtime")

async function copyIfExists(source, target) {
  try {
    await fs.access(source)
  } catch {
    return
  }
  await fs.rm(target, { force: true, recursive: true })
  await fs.cp(source, target, { force: true, recursive: true })
}

async function pruneOldRuntimeDirs(currentRuntimeDir) {
  let entries
  try {
    entries = await fs.readdir(runtimeRoot, { withFileTypes: true })
  } catch {
    return
  }
  const maxAgeMs = 7 * 24 * 60 * 60 * 1000
  const now = Date.now()
  await Promise.all(
    entries
      .filter((entry) => entry.isDirectory() && entry.name.startsWith("standalone-"))
      .map(async (entry) => {
        const candidate = path.join(runtimeRoot, entry.name)
        if (candidate === currentRuntimeDir) return
        try {
          const stat = await fs.stat(candidate)
          if (now - stat.mtimeMs > maxAgeMs) await fs.rm(candidate, { force: true, recursive: true })
        } catch {
          // Best-effort cleanup only. Startup must not fail because an old runtime copy is locked.
        }
      })
  )
}

async function main() {
  try {
    await fs.access(serverFile)
  } catch {
    throw new Error("Standalone build not found. Run `npm run build` before `npm run start`.")
  }

  await fs.mkdir(runtimeRoot, { recursive: true })
  const runtimeDir = path.join(runtimeRoot, `standalone-${Date.now()}-${process.pid}`)
  await fs.cp(standaloneDir, runtimeDir, { force: true, recursive: true })
  await copyIfExists(path.join(projectRoot, ".next", "static"), path.join(runtimeDir, ".next", "static"))
  await copyIfExists(path.join(projectRoot, "public"), path.join(runtimeDir, "public"))
  await pruneOldRuntimeDirs(runtimeDir)

  const child = spawn(process.execPath, ["server.js"], {
    cwd: runtimeDir,
    env: process.env,
    stdio: "inherit"
  })

  child.on("exit", (code, signal) => {
    if (signal) {
      process.kill(process.pid, signal)
      return
    }
    process.exit(code ?? 0)
  })
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
