import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { authorizeOrganizationAction } from "@/lib/authorization";

function denied(reason: string) {
  return NextResponse.json({ error: reason }, { status: 403 });
}

export async function GET(request: Request) {
  const organizationId = new URL(request.url).searchParams.get("organizationId");
  if (!organizationId) {
    return NextResponse.json({ error: "organizationId is required." }, { status: 400 });
  }

  // Budget visibility is distinct from access to the financial ledger.
  const access = await authorizeOrganizationAction(organizationId, "budgets:read");
  if (!access.allowed) return denied(access.reason);

  const financeAccess = await authorizeOrganizationAction(
    organizationId,
    "finance:read",
  );

  try {
    const [budgets, allocations, ledgerEntries, expenses] = await Promise.all([
      prisma.budget.findMany({
        where: { organizationId },
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          name: true,
          amount: true,
          currency: true,
          status: true,
          projectId: true,
          project: { select: { id: true, name: true } },
        },
      }),
      prisma.fundAllocation.findMany({
        where: { organizationId },
        orderBy: { createdAt: "desc" },
        take: 200,
        select: {
          id: true,
          budgetId: true,
          projectId: true,
          taskId: true,
          recipientId: true,
          amount: true,
          currency: true,
          purpose: true,
          status: true,
          decisionNote: true,
          createdAt: true,
          approvedAt: true,
        },
      }),
      financeAccess.allowed
        ? prisma.financialLedgerEntry.findMany({
            where: { organizationId },
            orderBy: { occurredAt: "desc" },
            take: 200,
            select: {
              id: true,
              journalId: true,
              accountCode: true,
              entryType: true,
              direction: true,
              amount: true,
              currency: true,
              description: true,
              occurredAt: true,
            },
          })
        : Promise.resolve([]),
      prisma.expense.groupBy({
        by: ["status", "currency"],
        where: { organizationId },
        _count: { _all: true },
        _sum: { amount: true },
      }),
    ]);

    const budgetTotals = budgets.map((budget) => {
      const approved = allocations
        .filter((item) => item.budgetId === budget.id && item.status === "APPROVED")
        .reduce((sum, item) => sum + Number(item.amount), 0);
      const amount = Number(budget.amount);
      return {
        ...budget,
        amount: budget.amount.toString(),
        approvedAllocations: approved.toFixed(2),
        availableAmount: Math.max(0, amount - approved).toFixed(2),
      };
    });

    const currencies = [...new Set(budgets.map((item) => item.currency))];
    const totals = currencies.map((currency) => {
      const matchingBudgets = budgetTotals.filter((item) => item.currency === currency);
      const matchingAllocations = allocations.filter((item) => item.currency === currency);
      return {
        currency,
        budgeted: matchingBudgets.reduce((sum, item) => sum + Number(item.amount), 0).toFixed(2),
        approved: matchingAllocations
          .filter((item) => item.status === "APPROVED")
          .reduce((sum, item) => sum + Number(item.amount), 0).toFixed(2),
        pending: matchingAllocations
          .filter((item) => item.status === "PENDING")
          .reduce((sum, item) => sum + Number(item.amount), 0).toFixed(2),
      };
    });

    return NextResponse.json({
      budgets: budgetTotals,
      allocations: allocations.map((item) => ({
        ...item,
        amount: item.amount.toString(),
      })),
      ledgerEntries: ledgerEntries.map((item) => ({
        ...item,
        amount: item.amount.toString(),
      })),
      totals,
      expenses: expenses.map((item) => ({
        status: item.status,
        currency: item.currency,
        count: item._count._all,
        total: (item._sum.amount ?? 0).toString(),
      })),
    });
  } catch {
    return NextResponse.json(
      { error: "Unable to load financial records." },
      { status: 500 },
    );
  }
}
