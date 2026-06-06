import "dotenv/config"
import fs from "node:fs/promises"
import { spawn } from "node:child_process"
import path from "node:path"
import { validateRuntimeEnv } from "../src/server/config/env"
import { backupTimestamp, parseDryRunFlag, relativeManifestPath, resolveBackupPaths, type BackupManifest } from "./backup-utils"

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

async function readPackageVersion() {
  const raw = await fs.readFile(path.resolve("package.json"), "utf8")
  return JSON.parse(raw) as { version?: string }
}

async function main() {
  const dryRun = parseDryRunFlag(process.argv.slice(2))
  const env = validateRuntimeEnv()
  if (!env.ok) {
    console.error("Backup preflight failed", JSON.stringify(env, null, 2))
    process.exit(1)
  }

  const databaseUrl = process.env.DATABASE_URL
  if (!databaseUrl) throw new Error("DATABASE_URL is required for backup")

  const paths = resolveBackupPaths({
    backupRoot: process.env.BACKUP_DIR ?? "./backups",
    uploadDir: process.env.UPLOAD_DIR ?? "./uploads"
  })
  const pgDumpBin = process.env.PG_DUMP_BIN ?? "pg_dump"
  const uploadsPresent = await exists(paths.uploadDir)

  if (dryRun) {
    console.log(
      JSON.stringify(
        {
          status: "dry_run",
          backupDir: paths.dir,
          databaseDump: paths.databaseFile,
          uploads: uploadsPresent ? paths.uploadsBackupDir : "not_found",
          pgDump: await commandVersion(pgDumpBin)
        },
        null,
        2
      )
    )
    return
  }

  await fs.mkdir(paths.dir, { recursive: true })
  await runCommand(pgDumpBin, ["--format=custom", "--no-owner", "--no-acl", "--file", paths.databaseFile, databaseUrl])

  let uploadsCopied = false
  if (uploadsPresent) {
    await fs.cp(paths.uploadDir, paths.uploadsBackupDir, { recursive: true, force: true })
    uploadsCopied = true
  }

  const packageInfo = await readPackageVersion()
  const manifest: BackupManifest = {
    app: "fuxktable",
    version: packageInfo.version ?? "unknown",
    createdAt: new Date().toISOString(),
    database: {
      file: relativeManifestPath(paths.databaseFile, paths.dir),
      format: "pg_dump_custom"
    },
    uploads: {
      copied: uploadsCopied,
      path: uploadsCopied ? relativeManifestPath(paths.uploadsBackupDir, paths.dir) : null
    },
    restore: {
      command: `FUXKTABLE_RESTORE_CONFIRM=restore npm run backup:restore -- ${paths.dir}`,
      confirmationEnv: "FUXKTABLE_RESTORE_CONFIRM=restore"
    }
  }
  await fs.writeFile(paths.manifestFile, `${JSON.stringify(manifest, null, 2)}\n`)

  console.log(
    JSON.stringify(
      {
        status: "ok",
        backupDir: paths.dir,
        database: relativeManifestPath(paths.databaseFile, paths.dir),
        uploads: uploadsCopied ? relativeManifestPath(paths.uploadsBackupDir, paths.dir) : "not_found",
        createdAt: manifest.createdAt,
        id: paths.id,
        timestamp: backupTimestamp()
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
