import { prisma } from "@/server/db/prisma"
import { NoopCache } from "@/server/adapters/cache/noop-cache"
import { InMemoryEventBus } from "@/server/adapters/event-bus/in-memory-event-bus"
import { DatabaseJobQueue } from "@/server/adapters/jobs/database-job-queue"
import { LocalStorageDriver } from "@/server/adapters/storage/local-storage-driver"

export const cache = new NoopCache()
export const eventBus = new InMemoryEventBus()
export const jobQueue = new DatabaseJobQueue(prisma)
export const storage = new LocalStorageDriver()
