import fsSync from "node:fs"
import fs from "node:fs/promises"
import path from "node:path"

export function readOptionValue(value: string | undefined) {
  if (!value) return undefined
  const trimmed = value.trim()
  if (!trimmed.startsWith("@")) return value
  const target = trimmed.slice(1).trim()
  if (!target) throw new Error("File reference must include a path, for example @payload.json")
  return fsSync.readFileSync(path.resolve(target), "utf8")
}

export function parseJson<T>(value: string | undefined, fallback: T): T {
  const resolved = readOptionValue(value)
  if (!resolved) return fallback
  try {
    return JSON.parse(resolved) as T
  } catch (error) {
    throw new Error(`Invalid JSON: ${error instanceof Error ? error.message : String(error)}`)
  }
}

export function parseSelectOptions(value: string | undefined) {
  if (!value) return undefined
  return value
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean)
    .map((label, index) => ({
      id: `opt_${index + 1}`,
      label,
      color: ["gray", "sky", "moss", "gold", "berry"][index % 5]
    }))
}

export function printJson(value: unknown) {
  process.stdout.write(`${JSON.stringify(value, null, 2)}\n`)
}

export async function readTextInput(options: { file?: string; text?: string }) {
  if (options.text) return options.text
  if (options.file) return fs.readFile(path.resolve(options.file), "utf8")
  throw new Error("Provide --file or --text")
}

export async function writeTextOutput(options: { out?: string }, text: string) {
  if (!options.out) {
    process.stdout.write(text)
    if (!text.endsWith("\n")) process.stdout.write("\n")
    return
  }
  const target = path.resolve(options.out)
  await fs.mkdir(path.dirname(target), { recursive: true })
  await fs.writeFile(target, text)
  printJson({ ok: true, path: target, bytes: Buffer.byteLength(text) })
}
