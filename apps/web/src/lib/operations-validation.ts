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
