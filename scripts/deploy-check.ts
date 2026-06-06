import "dotenv/config"
import fs from "node:fs/promises"
import path from "node:path"
import { prisma } from "../src/server/db/prisma"
import { validateRuntimeEnv } from "../src/server/config/env"

async function main() {
  const env = validateRuntimeEnv()
  const uploadDir = path.resolve(process.env.UPLOAD_DIR ?? "./uploads")
  await fs.mkdir(uploadDir, { recursive: true })
  const probe = path.join(uploadDir, ".deploy-check")
  await fs.writeFile(probe, "ok")
  await fs.rm(probe, { force: true })
  await prisma.$queryRaw`SELECT 1`

  if (!env.ok) {
    console.error("Deploy check failed", JSON.stringify(env, null, 2))
    process.exit(1)
  }

  console.log(
    JSON.stringify(
      {
        status: "ok",
        database: "ok",
        uploads: "writable",
        redis: env.redisConfigured ? "configured" : "not_configured",
        storage: env.storageDriver,
        warnings: env.warnings
      },
      null,
      2
    )
  )
}

main()
  .catch((error) => {
    console.error(error)
    process.exit(1)
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
