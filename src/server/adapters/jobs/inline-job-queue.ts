import crypto from "node:crypto"
import type { JobOptions, JobQueuePort, JobRef, JobStatus } from "@/server/ports/JobQueuePort"

export class InlineJobQueue implements JobQueuePort {
  private readonly jobs = new Map<string, JobStatus>()

  async enqueue<TPayload>(name: string, _payload: TPayload, options?: JobOptions): Promise<JobRef> {
    const id = crypto.randomUUID()
    const job: JobStatus = {
      id,
      name,
      status: "completed",
      attempts: 1,
      maxAttempts: options?.attempts ?? 1
    }
    this.jobs.set(id, job)
    return job
  }

  async getJob(jobId: string): Promise<JobStatus | null> {
    return this.jobs.get(jobId) ?? null
  }
}
