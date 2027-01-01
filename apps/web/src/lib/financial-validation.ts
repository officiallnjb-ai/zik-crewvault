export type JournalPosting = {
  accountCode: string;
  direction: "DEBIT" | "CREDIT";
  amountMinor: number;
};

export function toMinorUnits(value: string | number): number | null {
  const input = String(value).trim();

  if (!/^(0|[1-9]\d*)(\.\d{1,2})?$/.test(input)) {
    return null;
  }

  const [whole, fraction = ""] = input.split(".");
  const result = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));

  return Number.isSafeInteger(result) ? result : null;
}

export function isBalancedJournal(postings: JournalPosting[]): boolean {
  if (postings.length < 2) return false;

  let debits = 0;
  let credits = 0;

  for (const posting of postings) {
    if (
      !posting.accountCode.trim() ||
      !Number.isSafeInteger(posting.amountMinor) ||
      posting.amountMinor <= 0
    ) {
      return false;
    }

    if (posting.direction === "DEBIT") {
      debits += posting.amountMinor;
    } else if (posting.direction === "CREDIT") {
      credits += posting.amountMinor;
    } else {
      return false;
    }

    if (!Number.isSafeInteger(debits) || !Number.isSafeInteger(credits)) {
      return false;
    }
  }

  return debits > 0 && debits === credits;
}

export function availableBudgetMinor(
  budgetAmount: number,
  approvedAllocations: number,
): number | null {
  if (
    !Number.isSafeInteger(budgetAmount) ||
    !Number.isSafeInteger(approvedAllocations) ||
    budgetAmount < 0 ||
    approvedAllocations < 0
  ) {
    return null;
  }

  return budgetAmount - approvedAllocations;
}

export type ReconciliationPosting = {
  journalId: string;
  currency: string;
  direction: "DEBIT" | "CREDIT";
  amount: string | number;
};

export type JournalReconciliation = {
  journalId: string;
  currency: string;
  debitsMinor: number;
  creditsMinor: number;
  balanced: boolean;
};

/** Reconciles each journal independently per currency using integer minor units. */
export function reconcileJournalPostings(
  postings: ReconciliationPosting[],
): JournalReconciliation[] {
  const groups = new Map<string, JournalReconciliation>();
  for (const posting of postings) {
    if (!posting.journalId || !/^[A-Z]{3}$/.test(posting.currency)) {
      throw new Error("Invalid journal or currency in reconciliation input.");
    }
    const amountMinor = toMinorUnits(posting.amount);
    if (amountMinor === null || amountMinor <= 0) {
      throw new Error("Invalid amount in reconciliation input.");
    }
    if (posting.direction !== "DEBIT" && posting.direction !== "CREDIT") {
      throw new Error("Invalid ledger direction in reconciliation input.");
    }
    const key = `${posting.journalId}:${posting.currency}`;
    const group = groups.get(key) ?? {
      journalId: posting.journalId,
      currency: posting.currency,
      debitsMinor: 0,
      creditsMinor: 0,
      balanced: false,
    };
    if (posting.direction === "DEBIT") group.debitsMinor += amountMinor;
    else group.creditsMinor += amountMinor;
    if (!Number.isSafeInteger(group.debitsMinor) || !Number.isSafeInteger(group.creditsMinor)) {
      throw new Error("Reconciliation total exceeds safe monetary precision.");
    }
    groups.set(key, group);
  }
  return [...groups.values()].map((group) => ({
    ...group,
    balanced: group.debitsMinor > 0 && group.debitsMinor === group.creditsMinor,
  }));
}
