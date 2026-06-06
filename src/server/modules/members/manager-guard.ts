export function wouldLeaveWithoutManager({
  currentRole,
  nextRole,
  managerCount
}: {
  currentRole: string | null | undefined
  nextRole: string | null | undefined
  managerCount: number
}) {
  return currentRole === "manager" && nextRole !== "manager" && managerCount <= 1
}
