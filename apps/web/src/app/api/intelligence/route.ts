import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { authorizeOrganizationAction } from "@/lib/authorization";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const organizationId = new URL(request.url).searchParams.get("organizationId") || "";
  const access = await authorizeOrganizationAction(organizationId, "reports:read");
  if (!access.allowed) return NextResponse.json({ error: "Not authorized to view accountability intelligence." }, { status: 403 });

  const now = new Date();
  const [overdueTasks, submittedEvidence, rejectedEvidence, expensesWithoutReceipts, pendingExpenses, activeTasks] = await Promise.all([
    prisma.task.count({ where: { organizationId, dueAt: { lt: now }, status: { notIn: ["COMPLETED", "CANCELLED"] } } }),
    prisma.evidence.count({ where: { organizationId, status: "SUBMITTED" } }),
    prisma.evidence.count({ where: { organizationId, status: "REJECTED" } }),
    prisma.expense.count({ where: { organizationId, receiptStorageKey: null, status: { in: ["SUBMITTED", "REVIEWED", "APPROVED"] } } }),
    prisma.expense.count({ where: { organizationId, status: { in: ["SUBMITTED", "REVIEWED"] } } }),
    prisma.task.count({ where: { organizationId, status: { in: ["TODO", "IN_PROGRESS", "BLOCKED", "SUBMITTED"] } } }),
  ]);

  const signals = [
    { key: "overdue_tasks", severity: overdueTasks ? "warning" : "info", count: overdueTasks, title: "Overdue assignments", explanation: "Tasks past their due date that are not completed or cancelled.", recommendedAction: "Review ownership, blockers and revised delivery dates." },
    { key: "pending_evidence", severity: submittedEvidence ? "warning" : "info", count: submittedEvidence, title: "Evidence awaiting review", explanation: "Submitted deliverables have not yet received an acceptance decision.", recommendedAction: "Have an authorized manager review the submitted evidence." },
    { key: "rejected_evidence", severity: rejectedEvidence ? "warning" : "info", count: rejectedEvidence, title: "Rejected evidence records", explanation: "Evidence records were rejected and may need follow-up or resubmission.", recommendedAction: "Review the assessment notes and request corrected evidence where appropriate." },
    { key: "expenses_without_receipts", severity: expensesWithoutReceipts ? "warning" : "info", count: expensesWithoutReceipts, title: "Expenses without receipts", explanation: "Expense submissions in the active review lifecycle have no attached receipt.", recommendedAction: "Request supporting documentation before final financial approval." },
    { key: "pending_expenses", severity: pendingExpenses ? "warning" : "info", count: pendingExpenses, title: "Expenses awaiting decisions", explanation: "Expenses remain submitted or reviewed and are not yet financially resolved.", recommendedAction: "Complete the review and owner/finance decision workflow." },
    { key: "active_tasks", severity: "info", count: activeTasks, title: "Open assignments", explanation: "Tasks currently in the active execution lifecycle.", recommendedAction: "Monitor progress and confirm deliverables against task requirements." },
  ];

  return NextResponse.json({ generatedAt: now.toISOString(), methodology: "Deterministic rule-based indicators from recorded application data; not an automated fraud finding or proof of misconduct.", signals });
}
