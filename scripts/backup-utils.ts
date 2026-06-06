import path from "node:path"

export type BackupManifest = {
  app: "fuxktable"
  version: string
  createdAt: string
  database: {
    file: string
    format: "pg_dump_custom"
  }
  uploads: {
    copied: boolean
    path: string | null
  }
  restore: {
    command: string
    confirmationEnv: "FUXKTABLE_RESTORE_CONFIRM=restore"
  }
}

export function backupTimestamp(date = new Date()) {
  return date.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z")
}

export function backupId(date = new Date()) {
  return `fuxktable-${backupTimestamp(date)}`
}

export function resolveBackupPaths({
  backupRoot = "./backups",
  uploadDir = "./uploads",
  now = new Date()
}: {
  backupRoot?: string
  uploadDir?: string
  now?: Date
}) {
  const root = path.resolve(backupRoot)
  const id = backupId(now)
  const dir = path.join(root, id)
  return {
    id,
    root,
    dir,
    databaseFile: path.join(dir, "database.dump"),
    manifestFile: path.join(dir, "manifest.json"),
    uploadDir: path.resolve(uploadDir),
    uploadsBackupDir: path.join(dir, "uploads")
  }
}

export function parseDryRunFlag(args: string[]) {
  return args.includes("--dry-run")
}

export function restoreConfirmed(value: string | undefined) {
  return value === "restore"
}

export function relativeManifestPath(filePath: string, backupDir: string) {
  return path.relative(backupDir, filePath).replace(/\\/g, "/")
}
