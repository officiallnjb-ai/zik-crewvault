import { createHmac, timingSafeEqual } from "node:crypto";
import { prisma } from "@/lib/prisma";


function json(data: unknown, status = 200) {
  return Response.json(data, { status });
}

function redact(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(redact);

  if (value && typeof value === "object") {
    const result: Record<string, unknown> = {};

    for (const [key, item] of Object.entries(value)) {
      if (/^(code|otp|cvv|cvc|pan|card_number|cardnumber|wallet_link|wallet_url|authorization|api_key|secret|password|token|signature)$/i.test(key)) {
        result[key] = "[REDACTED]";
      } else {
        result[key] = redact(item);
      }
    }
    return result;
  }

  return value;
}

function validSignature(raw: string, supplied: string, secret: string) {
  const hex = supplied.replace(/^sha256=/i, "").trim();

  if (!/^[a-f0-9]{64}$/i.test(hex)) return false;

  const expected = createHmac("sha256", secret).update(raw).digest();
  const received = Buffer.from(hex, "hex");

  return received.length === expected.length &&
    timingSafeEqual(received, expected);
}

export async function GET() {
  return json({
    service: "CREWVAULT VIBED webhook",
    endpoint: "available",
    signingSecretConfigured: Boolean(process.env.VIBED_WEBHOOK_SECRET),
  });
}

export async function POST(request: Request) {
  const secret = process.env.VIBED_WEBHOOK_SECRET;

  if (!secret) {
    return json({ error: "Webhook signing secret is not configured." }, 503);
  }

  const raw = await request.text();

  if (raw.length > 1_000_000) {
    return json({ error: "Payload too large." }, 413);
  }

  const signature = request.headers.get("X-Vibed-Signature") ?? "";

  if (!validSignature(raw, signature, secret)) {
    return json({ error: "Invalid webhook signature." }, 401);
  }

  let body: Record<string, unknown>;

  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return json({ error: "Invalid webhook payload." }, 400);
    }
    body = parsed as Record<string, unknown>;
  } catch {
    return json({ error: "Invalid JSON payload." }, 400);
  }

  const eventId = body.id ?? body.event_id ?? body.eventId;
  const eventType = body.type ?? body.event_type ?? body.event;

  if (
    typeof eventId !== "string" || !eventId.trim() ||
    eventId.length > 256 ||
    typeof eventType !== "string" || !eventType.trim() ||
    eventType.length > 128
  ) {
    return json({ error: "Missing or invalid event identity." }, 400);
  }

  try {
    const existing = await prisma.webhookEvent.findUnique({
      where: { providerEventId: eventId },
      select: { id: true },
    });

    if (existing) return json({ received: true, duplicate: true });

    await prisma.webhookEvent.create({
      data: {
        provider: "VIBED",
        providerEventId: eventId,
        eventType,
        status: "RECEIVED",
        payload: redact(body) as never,
      },
    });

    return json({ received: true, duplicate: false }, 202);
  } catch (error) {
    if (
      error && typeof error === "object" &&
      "code" in error && error.code === "P2002"
    ) {
      return json({ received: true, duplicate: true });
    }

    return json({ error: "Webhook could not be recorded." }, 500);
  }
}
