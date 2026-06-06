import path from "node:path"
import { describe, expect, it } from "vitest"
import { backupId, backupTimestamp, parseDryRunFlag, relativeManifestPath, resolveBackupPaths, restoreConfirmed } from "./backup-utils"

describe("backup utilities", () => {
  it("generates stable UTC backup identifiers", () => {
    const date = new Date("2026-06-02T05:06:07.089Z")

    expect(backupTimestamp(date)).toBe("20260602T050607Z")
    expect(backupId(date)).toBe("fuxktable-20260602T050607Z")
  })

  it("resolves backup paths under a timestamped directory", () => {
    const result = resolveBackupPaths({
      backupRoot: "tmp-backups",
      uploadDir: "tmp-uploads",
      now: new Date("2026-06-02T05:06:07.089Z")
    })

    expect(result.id).toBe("fuxktable-20260602T050607Z")
    expect(result.dir).toBe(path.resolve("tmp-backups", "fuxktable-20260602T050607Z"))
    expect(result.databaseFile).toBe(path.join(result.dir, "database.dump"))
    expect(result.uploadDir).toBe(path.resolve("tmp-uploads"))
  })

  it("keeps restore confirmation explicit", () => {
    expect(restoreConfirmed(undefined)).toBe(false)
    expect(restoreConfirmed("yes")).toBe(false)
    expect(restoreConfirmed("restore")).toBe(true)
  })

  it("parses dry-run flags and normalizes manifest paths", () => {
    expect(parseDryRunFlag(["--dry-run"])).toBe(true)
    expect(parseDryRunFlag(["backup"])).toBe(false)
    expect(relativeManifestPath(path.join("C:\\", "backup", "uploads"), path.join("C:\\", "backup"))).toBe("uploads")
  })
})
