import "dotenv/config"
import fs from "node:fs/promises"
import { spawn } from "node:child_process"
import path from "node:path"
import { validateRuntimeEnv } from "../src/server/config/env"
import { backupTimestamp, parseDryRunFlag, restoreConfirmed, type BackupManifest } from "./backup-utils"

async function exists(target: string) {
  try {
    await fs.access(target)
    return true
  } catch {
    return false
  }
}

function runCommand(command: string, args: string[]) {
  return new Promise<void>((resolve, reject) => {
    const child = spawn(command, args, { env: process.env, stdio: ["ignore", "pipe", "pipe"] })
    let stderr = ""
    child.stderr.on("data", (chunk) => {
      stderr += String(chunk)
    })
    child.on("error", reject)
    child.on("close", (code) => {
      if (code === 0) resolve()
      else reject(new Error(`${command} exited with ${code}${stderr ? `: ${stderr.trim()}` : ""}`))
    })
  })
}

async function commandVersion(command: string) {
  try {
    await runCommand(command, ["--version"])
    return "available"
  } catch {
    return "not_found"
  }
}

async function readManifest(backupDir: string) {
  const manifestPath = path.join(backupDir, "manifest.json")
  const manifest = JSON.parse(await fs.readFile(manifestPath, "utf8")) as BackupManifest
  if (manifest.app !== "fuxktable") throw new Error("Backup manifest is not for Fuxktable")
  return manifest
}

function firstPathArg(args: string[]) {
  return args.find((arg) => arg !== "--dry-run")
}

async function main() {
  const args = process.argv.slice(2)
  const dryRun = parseDryRunFlag(args)
  const backupDirArg = firstPathArg(args)
  if (!backupDirArg) {
    console.error("Usage: npm run backup:restore -- <backup-dir> [--dry-run]")
    process.exit(1)
  }

  const env = validateRuntimeEnv()
  if (!env.ok) {
    console.error("Restore preflight failed", JSON.stringify(env, null, 2))
    process.exit(1)
  }

  const databaseUrl = process.env.DATABASE_URL
  if (!databaseUrl) throw new Error("DATABASE_URL is required for restore")

  const backupDir = path.resolve(backupDirArg)
  const manifest = await readManifest(backupDir)
  const databaseFile = path.resolve(backupDir, manifest.database.file)
  const uploadsSourceDir = manifest.uploads.path ? path.resolve(backupDir, manifest.uploads.path) : null
  const uploadDir = path.resolve(process.env.UPLOAD_DIR ?? "./uploads")
  const pgRestoreBin = process.env.PG_RESTORE_BIN ?? "pg_restore"

  const preflight = {
    status: dryRun ? "dry_run" : "ready",
    backupDir,
    databaseDump: databaseFile,
    databaseDumpExists: await exists(databaseFile),
    uploadsSource: uploadsSourceDir,
    uploadsSourceExists: uploadsSourceDir ? await exists(uploadsSourceDir) : false,
    uploadDir,
    pgRestore: await commandVersion(pgRestoreBin),
    requiresConfirmation: "FUXKTABLE_RESTORE_CONFIRM=restore"
  }

  if (dryRun) {
    console.log(JSON.stringify(preflight, null, 2))
    return
  }

  if (!restoreConfirmed(process.env.FUXKTABLE_RESTORE_CONFIRM)) {
    console.error("Restore refused. Set FUXKTABLE_RESTORE_CONFIRM=restore after reviewing a dry run.")
    console.error(JSON.stringify(preflight, null, 2))
    process.exit(1)
  }

  if (!preflight.databaseDumpExists) throw new Error(`Database dump not found: ${databaseFile}`)
  await runCommand(pgRestoreBin, ["--clean", "--if-exists", "--no-owner", "--no-acl", "--dbname", databaseUrl, databaseFile])

  let uploadsSafetyDir: string | null = null
  if (uploadsSourceDir && preflight.uploadsSourceExists) {
    uploadsSafetyDir = path.join(backupDir, `pre-restore-uploads-${backupTimestamp()}`)
    if (await exists(uploadDir)) await fs.cp(uploadDir, uploadsSafetyDir, { recursive: true, force: true })
    await fs.rm(uploadDir, { recursive: true, force: true })
    await fs.mkdir(path.dirname(uploadDir), { recursive: true })
    await fs.cp(uploadsSourceDir, uploadDir, { recursive: true, force: true })
  }

  console.log(
    JSON.stringify(
      {
        status: "ok",
        backupDir,
        database: "restored",
        uploads: uploadsSourceDir && preflight.uploadsSourceExists ? "restored" : "skipped",
        uploadsSafetyDir
      },
      null,
      2
    )
  )
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
