import { badRequest } from "@/server/common/errors"

export type ApprovalAction = "submit" | "approve" | "reject" | "reopen"
export type ApprovalState = "draft" | "review" | "approved" | "rejected"

export const approvalActivityByAction: Record<ApprovalAction, string> = {
  submit: "approval.submitted",
  approve: "approval.approved",
  reject: "approval.rejected",
  reopen: "approval.reopened"
}

const approvalTransitions: Record<ApprovalAction, { from: Array<ApprovalState | null>; to: ApprovalState }> = {
  submit: { from: [null, "draft", "rejected"], to: "review" },
  approve: { from: ["review"], to: "approved" },
  reject: { from: ["review"], to: "rejected" },
  reopen: { from: ["approved", "rejected"], to: "draft" }
}

export function nextApprovalState(current: ApprovalState | null, action: ApprovalAction) {
  const transition = approvalTransitions[action]
  if (!transition.from.includes(current)) {
    throw badRequest(`Cannot ${action} approval from ${current ?? "empty"} state`)
  }
  return { from: current, to: transition.to }
}
