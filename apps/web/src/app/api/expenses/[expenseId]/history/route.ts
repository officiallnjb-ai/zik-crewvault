import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { authorizeOrganizationAction } from "@/lib/authorization";

export const runtime = "nodejs";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ expenseId: string }> },
) {
  const organizationId = request.nextUrl.searchParams.get("organizationId") || "";
  const { expenseId } = await context.params;
  if (!expenseId || expenseId.length > 128) {
    return NextResponse.json({ error: "Invalid expense reference." }, { status: 400 });
  }

  const auth = await authorizeOrganizationAction(organizationId, "expenses:read");
  if (!auth.allowed) {
    return NextResponse.json({ error: "Not authorized to view expense history." }, { status: 403 });
  }

  const expense = await prisma.expense.findFirst({
    where: {
      id: expenseId,
      organizationId,
      ...(auth.access.role === "EMPLOYEE" ? { submittedById: auth.access.membershipId } : {}),
    },
    select: { id: true },
  });
  if (!expense) {
    return NextResponse.json({ error: "Expense not found." }, { status: 404 });
  }

  const events = await prisma.expenseApprovalEvent.findMany({
    where: { expenseId, organizationId },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: {
      id: true, action: true, actorRole: true, previousStatus: true,
      newStatus: true, note: true, createdAt: true,
      actor: { select: { user: { select: { name: true } } } },
    },
  });

  return NextResponse.json({ events });
}
