export type TransactionStatus =
  | "PENDING"
  | "COMPLETED"
  | "DECLINED"
  | "REVERSED"
  | "REFUNDED";

export type TopUpStatus =
  | "PENDING"
  | "COMPLETED"
  | "FAILED"
  | "REVERSED";

export function parseProviderAmount(value: unknown): string | null {
  if (
    (typeof value !== "number" && typeof value !== "string") ||
    String(value).trim() === ""
  ) {
    return null;
  }

  const amount = Number(value);
  if (!Number.isFinite(amount) || amount === 0) return null;

  const cents = Math.round(Math.abs(amount) * 100);
  if (!Number.isSafeInteger(cents)) return null;

  if (Math.abs(Math.abs(amount) * 100 - cents) > 0.000001) {
    return null;
  }

  return (cents / 100).toFixed(2);
}

export function mapTransactionStatus(
  status: unknown,
  outcome?: unknown,
  kind?: unknown,
): TransactionStatus | null {
  const signals = [status, outcome, kind]
    .filter((value): value is string => typeof value === "string")
    .map((value) => value.trim().toLowerCase());

  if (signals.some((value) => value.includes("refund"))) {
    return "REFUNDED";
  }

  if (signals.some((value) => value.includes("revers"))) {
    return "REVERSED";
  }

  if (signals.some((value) => value.includes("declin"))) {
    return "DECLINED";
  }

  if (signals.some((value) => ["pending", "processing"].includes(value))) {
    return "PENDING";
  }

  if (
    signals.some((value) =>
      ["success", "successful", "approved", "completed", "complete"].includes(value),
    )
  ) {
    return "COMPLETED";
  }

  return null;
}

export function canAdvanceTransactionStatus(
  current: TransactionStatus,
  incoming: TransactionStatus,
): boolean {
  if (current === "PENDING") return true;

  if (current === "COMPLETED") {
    return incoming === "REFUNDED" || incoming === "REVERSED";
  }

  return false;
}

export function resolveTopUpStatus(
  current: TopUpStatus,
  incoming: "COMPLETED" | "FAILED",
): TopUpStatus {
  return current === "PENDING" ? incoming : current;
}

export function canUseUniquePendingTopUpFallback(
  providerReference: string | null,
  pendingCount: number,
): boolean {
  return !providerReference && pendingCount === 1;
}
