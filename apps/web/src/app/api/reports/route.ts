import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { authorizeOrganizationAction } from "@/lib/authorization";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const organizationId = new URL(request.url).searchParams.get("organizationId") || "";
  const access = await authorizeOrganizationAction(organizationId, "reports:read");
  if (!access.allowed) return NextResponse.json({ error: "Not authorized to view reports." }, { status: 403 });

  const [projects, tasks, budgets, allocations, expenses, evidence, transactions] = await Promise.all([
    prisma.project.count({ where: { organizationId } }),
    prisma.task.groupBy({ by: ["status"], where: { organizationId }, _count: { _all: true } }),
    prisma.budget.findMany({ where: { organizationId }, select: { amount: true, currency: true, status: true } }),
    prisma.fundAllocation.groupBy({ by: ["status", "currency"], where: { organizationId }, _sum: { amount: true }, _count: { _all: true } }),
    prisma.expense.groupBy({ by: ["status", "currency"], where: { organizationId }, _sum: { amount: true }, _count: { _all: true } }),
    prisma.evidence.groupBy({ by: ["status"], where: { organizationId }, _count: { _all: true } }),
    prisma.cardTransaction.count({ where: { organizationId } }),
  ]);

  const budgetTotals = [...new Set(budgets.map((item) => item.currency))].map((currency) => ({
    currency, count: budgets.filter((item) => item.currency === currency).length,
    total: budgets.filter((item) => item.currency === currency).reduce((sum, item) => sum + Number(item.amount), 0).toFixed(2),
  }));

  return NextResponse.json({
    generatedAt: new Date().toISOString(),
    projects, transactions,
    tasks: tasks.map((item) => ({ status: item.status, count: item._count._all })),
    budgets: budgetTotals,
    allocations: allocations.map((item) => ({ status: item.status, currency: item.currency, count: item._count._all, total: (item._sum.amount ?? 0).toString() })),
    expenses: expenses.map((item) => ({ status: item.status, currency: item.currency, count: item._count._all, total: (item._sum.amount ?? 0).toString() })),
    evidence: evidence.map((item) => ({ status: item.status, count: item._count._all })),
  });
}
