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
