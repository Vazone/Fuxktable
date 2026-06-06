export interface JobOptions {
  delayMs?: number
  attempts?: number
  priority?: number
}

export interface JobRef {
  id: string
  name: string
  status: "pending" | "running" | "completed" | "failed"
}

export interface JobStatus extends JobRef {
  attempts: number
  maxAttempts: number
  error?: string | null
}

export interface JobQueuePort {
  enqueue<TPayload>(name: string, payload: TPayload, options?: JobOptions): Promise<JobRef>
  getJob(jobId: string): Promise<JobStatus | null>
}
