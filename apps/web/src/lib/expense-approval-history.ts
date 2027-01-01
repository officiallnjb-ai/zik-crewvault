export type ExpenseLifecycleStatus = "SUBMITTED" | "REVIEWED" | "APPROVED" | "REJECTED";
export type ExpenseLifecycleAction = "review" | "approve" | "reject";

export function resolveExpenseTransition(
  currentStatus: ExpenseLifecycleStatus,
  action: ExpenseLifecycleAction,
): { previousStatus: ExpenseLifecycleStatus; newStatus: ExpenseLifecycleStatus; eventAction: "REVIEWED" | "APPROVED" | "REJECTED" } | null {
  if (action === "review" && currentStatus === "SUBMITTED") {
    return { previousStatus: currentStatus, newStatus: "REVIEWED", eventAction: "REVIEWED" };
  }
  if (action === "approve" && currentStatus === "REVIEWED") {
    return { previousStatus: currentStatus, newStatus: "APPROVED", eventAction: "APPROVED" };
  }
  if (action === "reject" && currentStatus === "REVIEWED") {
    return { previousStatus: currentStatus, newStatus: "REJECTED", eventAction: "REJECTED" };
  }
  return null;
}
