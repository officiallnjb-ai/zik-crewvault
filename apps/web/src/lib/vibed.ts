const BASE_URL = (
  process.env.VIBED_BASE_URL || "https://vibed.cards/api/v1"
).replace(/\/+$/, "");

export class VibedError extends Error {
  constructor(
    message: string,
    public status: number,
    public code?: string,
  ) {
    super(message);
    this.name = "VibedError";
  }
}

export async function vibedRequest<T>(
  endpoint: string,
  options: {
    method?: "GET" | "POST";
    body?: Record<string, unknown>;
    idempotencyKey?: string;
  } = {},
): Promise<T> {
  const key = process.env.VIBED_API_KEY;
  if (!key) throw new Error("VIBED_API_KEY is not configured.");

  const response = await fetch(`${BASE_URL}${endpoint}`, {
    method: options.method ?? "GET",
    headers: {
      Authorization: `Bearer ${key}`,
      Accept: "application/json",
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      ...(options.idempotencyKey
        ? { "Idempotency-Key": options.idempotencyKey }
        : {}),
    },
    ...(options.body ? { body: JSON.stringify(options.body) } : {}),
    cache: "no-store",
    signal: AbortSignal.timeout(20000),
  });

  const data: unknown = await response.json().catch(() => ({}));

  if (!response.ok) {
    const payload =
      data && typeof data === "object"
        ? (data as Record<string, unknown>)
        : {};
    const code =
      typeof payload.code === "string" ? payload.code : undefined;

    // Do not expose raw provider messages or payloads to clients.
    throw new VibedError("VIBED rejected or could not confirm the request.", response.status, code);
  }

  return data as T;
}
