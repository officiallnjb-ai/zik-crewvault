
import { readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getActiveOrganizationMembership } from "@/lib/authorization";

const STORAGE_ROOT = resolve(
  /*turbopackIgnore: true*/
  process.env.CREWVAULT_EXPENSE_DIR ||
    "/home/boxd/.local/share/zik-crewvault/expenses",
);

export async function GET(
  _request: Request,
  context: { params: Promise<{ expenseId: string }> },
) {
  const { expenseId } = await context.params;
  const expense = await prisma.expense.findUnique({ where: { id: expenseId } });
  if (!expense || !expense.receiptStorageKey) {
    return NextResponse.json({ error: "Receipt not found." }, { status: 404 });
  }

  const access = await getActiveOrganizationMembership(expense.organizationId);
  if (!access) return NextResponse.json({ error: "Unauthorized." }, { status: 401 });

  const privileged = ["OWNER", "ADMIN", "MANAGER", "FINANCE"].includes(access.role);
  if (!privileged && !(access.role === "EMPLOYEE" && expense.submittedById === access.membershipId)) {
    return NextResponse.json({ error: "Not authorized to view this receipt." }, { status: 403 });
  }

  if (!/^[a-f0-9]{64}$/.test(expense.receiptStorageKey)) {
    return NextResponse.json({ error: "Invalid receipt reference." }, { status: 500 });
  }

  try {
    const bytes = await readFile(join(STORAGE_ROOT, expense.receiptStorageKey));
    return new NextResponse(new Uint8Array(bytes), {
      headers: {
        "Content-Type": expense.receiptMimeType || "application/octet-stream",
        "Content-Disposition": `attachment; filename="${(expense.receiptFileName || "receipt").replace(/["\\\r\n]/g, "_")}"`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return NextResponse.json({ error: "Receipt file is unavailable." }, { status: 404 });
  }
}
