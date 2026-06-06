#!/usr/bin/env node
import { spawnSync } from "node:child_process"
import path from "node:path"
import process from "node:process"
import { fileURLToPath } from "node:url"

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const tsx = path.join(root, "node_modules", "tsx", "dist", "cli.mjs")
const cli = path.join(root, "src", "cli", "index.ts")
const result = spawnSync(process.execPath, [tsx, cli, ...process.argv.slice(2)], {
  cwd: root,
  stdio: "inherit",
  env: process.env
})

process.exit(result.status ?? 1)
