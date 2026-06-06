import { z } from "zod"

export const recordScopeSchema = z.enum(["workspace", "creator", "ownerField", "filter"])
export type RecordScope = z.infer<typeof recordScopeSchema>
