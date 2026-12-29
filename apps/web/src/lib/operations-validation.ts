/**
 * A budget cannot be closed while allocation requests are unresolved.
 * Invalid counts fail closed.
 */
export function canCloseBudget(pendingAllocationCount: number): boolean {
  return Number.isSafeInteger(pendingAllocationCount) &&
    pendingAllocationCount === 0;
}

export function isValidDateRange(
  startsAt: Date | null,
  endsAt: Date | null
): boolean {
  return !startsAt || !endsAt || startsAt.getTime() <= endsAt.getTime();
}

export function canReviewTask(
  currentStatus: string,
  nextStatus: string
): boolean {
  return currentStatus === "SUBMITTED" &&
    ["COMPLETED", "BLOCKED", "TODO"].includes(nextStatus);
}
