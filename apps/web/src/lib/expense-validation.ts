
export const MAX_RECEIPT_SIZE = 10 * 1024 * 1024;

export function parseExpenseAmount(value: unknown): string | null {
  if (typeof value !== "string" && typeof value !== "number") return null;
  const raw = String(value).trim();
  if (!/^(0|[1-9]\d{0,14})(\.\d{1,2})?$/.test(raw)) return null;
  const amount = Number(raw);
  if (!Number.isFinite(amount) || amount <= 0) return null;
  return amount.toFixed(2);
}

export function validExpenseText(value: unknown, min: number, max: number): value is string {
  return typeof value === "string" && value.trim().length >= min && value.trim().length <= max;
}

export function sanitizeReceiptName(value: string): string {
  const name = value.normalize("NFKC").replace(/[^\w.\- ()]/g, "_").slice(0, 120);
  return name && name !== "." && name !== ".." ? name : "receipt";
}
