import "dotenv/config"
import { prisma } from "../src/server/db/prisma"
import { hashPassword } from "../src/server/auth/password"

async function main() {
  const email = process.env.SEED_OWNER_EMAIL ?? "owner@example.com"
  const password = process.env.SEED_OWNER_PASSWORD ?? "password123"

  const user = await prisma.user.upsert({
    where: { email },
    update: {},
    create: {
      email,
      name: "Owner",
      passwordHash: await hashPassword(password)
    }
  })

  const existingWorkspace = await prisma.workspace.findFirst({
    where: { ownerId: user.id, deletedAt: null }
  })

  if (!existingWorkspace) {
    const workspace = await prisma.workspace.create({
      data: {
        name: "默认工作区",
        icon: "M",
        ownerId: user.id
      }
    })
    await prisma.workspaceMember.create({
      data: {
        workspaceId: workspace.id,
        userId: user.id,
        role: "owner"
      }
    })
  }

  console.log(`Seed owner ready: ${email}`)
}

main()
  .catch((error) => {
    console.error(error)
    process.exit(1)
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
