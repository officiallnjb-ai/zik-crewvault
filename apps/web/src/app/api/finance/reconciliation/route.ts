import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { authorizeOrganizationAction } from "@/lib/authorization";
import { reconcileJournalPostings } from "@/lib/financial-validation";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const organizationId = new URL(request.url).searchParams.get("organizationId") || "";
  const access = await authorizeOrganizationAction(organizationId, "finance:read");
  if (!access.allowed) return NextResponse.json({ error: "Not authorized to reconcile financial records." }, { status: 403 });

  try {
    const [postings, journals] = await Promise.all([
      prisma.financialLedgerEntry.findMany({
        where: { organizationId },
        select: { journalId: true, currency: true, direction: true, amount: true },
        orderBy: { createdAt: "asc" },
      }),
      prisma.financialLedgerJournal.findMany({
        where: { organizationId },
        select: { id: true, description: true, reference: true, createdAt: true },
        orderBy: { createdAt: "desc" },
      }),
    ]);
    const reconciliations = reconcileJournalPostings(postings.map((item) => ({
      journalId: item.journalId,
      currency: item.currency,
      direction: item.direction,
      amount: item.amount.toString(),
    })));
    const journalById = new Map(journals.map((journal) => [journal.id, journal]));
    const results = reconciliations.map((item) => ({
      ...item,
      debits: (item.debitsMinor / 100).toFixed(2),
      credits: (item.creditsMinor / 100).toFixed(2),
      journal: journalById.get(item.journalId) ?? null,
    }));
    const unbalanced = results.filter((item) => !item.balanced);
    const journalIdsWithEntries = new Set(results.map((item) => item.journalId));
    const emptyJournals = journals.filter((journal) => !journalIdsWithEntries.has(journal.id));
    return NextResponse.json({
      checkedAt: new Date().toISOString(),
      totalJournalCurrencyGroups: results.length,
      balanced: results.length - unbalanced.length,
      unbalanced: unbalanced.length,
      emptyJournals: emptyJournals.length,
      results,
      emptyJournalReferences: emptyJournals.map(({ id, description, reference, createdAt }) => ({ id, description, reference, createdAt })),
    });
  } catch (error) {
    console.error("Financial reconciliation failed:", error);
    return NextResponse.json({ error: "Unable to reconcile the financial ledger." }, { status: 500 });
  }
}
