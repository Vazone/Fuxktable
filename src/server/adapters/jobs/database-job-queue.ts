import type { PrismaClient } from "@prisma/client"
import type { JobOptions, JobQueuePort, JobRef, JobStatus } from "@/server/ports/JobQueuePort"

export class DatabaseJobQueue implements JobQueuePort {
  constructor(private readonly db: PrismaClient) {}

  async enqueue<TPayload>(name: string, payload: TPayload, options?: JobOptions): Promise<JobRef> {
    const job = await this.db.job.create({
      data: {
        name,
        payload: payload as object,
        status: "pending",
        maxAttempts: options?.attempts ?? 1,
        scheduledAt: new Date(Date.now() + (options?.delayMs ?? 0))
      }
    })

    return {
      id: job.id,
      name: job.name,
      status: job.status as JobRef["status"]
    }
  }

  async getJob(jobId: string): Promise<JobStatus | null> {
    const job = await this.db.job.findUnique({ where: { id: jobId } })
    if (!job) return null
    return {
      id: job.id,
      name: job.name,
      status: job.status as JobStatus["status"],
      attempts: job.attempts,
      maxAttempts: job.maxAttempts,
      error: job.error
    }
  }
}
