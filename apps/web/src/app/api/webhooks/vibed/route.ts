import { createHmac, timingSafeEqual } from "node:crypto";
import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import {
  canAdvanceTransactionStatus,
  canUseUniquePendingTopUpFallback,
  mapTransactionStatus,
  parseProviderAmount,
  resolveTopUpStatus,
} from "@/lib/vibed-webhooks";


type JsonObject = Record<string, unknown>;

function isObject(value: unknown): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function redact(value: unknown): unknown {
  const sensitive =
    /^(code|otp|cvv|cvc|pan|card_number|cardnumber|number|expiry|wallet_link|wallet_url|authorization|api_key|secret|password|token|signature)$/i;

  if (Array.isArray(value)) return value.map(redact);

  if (isObject(value)) {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [
        key,
        sensitive.test(key) ? "[REDACTED]" : redact(item),
      ]),
    );
  }

  return value;
}

function validSignature(rawBody: string, supplied: string, secret: string) {
  const signature = supplied.replace(/^sha256=/i, "").trim();

  if (!/^[a-f0-9]{64}$/i.test(signature)) return false;

  const expected = createHmac("sha256", secret)
    .update(rawBody)
    .digest();

  const received = Buffer.from(signature, "hex");

  return (
    received.length === expected.length &&
    timingSafeEqual(expected, received)
  );
}

function stringField(value: unknown): string | null {
  return typeof value === "string" && value.trim()
    ? value.trim()
    : null;
}

function dateField(value: unknown): Date | null {
  if (typeof value !== "string" && typeof value !== "number") {
    return null;
  }

  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function topUpReference(data: JsonObject): string | null {
  const nested = isObject(data.topup) ? data.topup : {};

  return stringField(
    data.topup_id ??
    data.top_up_id ??
    data.provider_reference ??
    data.reference ??
    nested.id ??
    nested.reference ??
    data.id,
  );
}

async function markProcessed(
  eventId: string,
  organizationId?: string | null,
) {
  await prisma.webhookEvent.update({
    where: { id: eventId },
    data: {
      ...(organizationId ? { organizationId } : {}),
      status: "PROCESSED",
      processedAt: new Date(),
      errorMessage: null,
    },
  });
}

async function leaveForRetry(eventId: string, reason: string) {
  await prisma.webhookEvent.update({
    where: { id: eventId },
    data: {
      status: "RECEIVED",
      errorMessage: reason,
    },
  });
}

export async function GET() {
  return Response.json({
    service: "VIBED webhook endpoint",
    configured: Boolean(process.env.VIBED_WEBHOOK_SECRET),
  });
}

export async function POST(request: Request) {
  const secret = process.env.VIBED_WEBHOOK_SECRET;

  if (!secret) {
    return Response.json(
      { error: "Webhook secret is not configured." },
      { status: 503 },
    );
  }

  const rawBody = await request.text();

  if (Buffer.byteLength(rawBody, "utf8") > 1_000_000) {
    return Response.json({ error: "Payload too large." }, { status: 413 });
  }

  const signature = request.headers.get("x-vibed-signature") ?? "";

  if (!validSignature(rawBody, signature, secret)) {
    return Response.json({ error: "Invalid signature." }, { status: 401 });
  }

  let body: unknown;

  try {
    body = JSON.parse(rawBody);
  } catch {
    return Response.json({ error: "Invalid JSON." }, { status: 400 });
  }

  if (!isObject(body)) {
    return Response.json({ error: "Invalid event body." }, { status: 400 });
  }

  const eventId = stringField(body.id ?? body.event_id ?? body.eventId);
  const eventType = stringField(body.type ?? body.event_type ?? body.event);

  if (!eventId || !eventType) {
    return Response.json(
      { error: "Event ID and event type are required." },
      { status: 400 },
    );
  }

  const data = isObject(body.data) ? body.data : {};
  const safePayload = redact(body) as Prisma.InputJsonValue;

  try {
    let event = await prisma.webhookEvent.findUnique({
      where: { providerEventId: eventId },
    });

    if (event?.status === "PROCESSED") {
      return Response.json({ received: true, duplicate: true });
    }

    if (!event) {
      try {
        event = await prisma.webhookEvent.create({
          data: {
            provider: "VIBED",
            providerEventId: eventId,
            eventType,
            status: "RECEIVED",
            payload: safePayload,
          },
        });
      } catch (error) {
        if (isObject(error) && error.code === "P2002") {
          event = await prisma.webhookEvent.findUnique({
            where: { providerEventId: eventId },
          });
        } else {
          throw error;
        }
      }
    }

    if (!event) {
      return Response.json(
        { error: "Could not persist webhook event." },
        { status: 503 },
      );
    }

    if (event.status === "PROCESSED") {
      return Response.json({ received: true, duplicate: true });
    }

    if (eventType === "test.ping") {
      await markProcessed(event.id);
      return Response.json({ received: true, processed: true });
    }

    if (eventType === "card.issued" || eventType === "card.failed") {
      const providerCardId = stringField(data.card_id);

      if (!providerCardId) {
        await prisma.webhookEvent.update({
          where: { id: event.id },
          data: {
            status: "FAILED",
            errorMessage: "Card event is missing data.card_id.",
          },
        });

        return Response.json(
          { error: "Card event is missing its provider card ID." },
          { status: 400 },
        );
      }

      const card = await prisma.card.findUnique({
        where: { providerCardId },
        select: { id: true, organizationId: true },
      });

      if (!card) {
        await leaveForRetry(
          event.id,
          "Card not matched yet; awaiting provider retry.",
        );

        return Response.json(
          { error: "Card not matched yet; retry this event." },
          { status: 503 },
        );
      }

      await prisma.$transaction(async (tx) => {
        await tx.card.updateMany({
          where:
            eventType === "card.issued"
              ? {
                  id: card.id,
                  status: { notIn: ["FAILED", "TERMINATED", "FROZEN"] },
                }
              : {
                  id: card.id,
                  status: { not: "TERMINATED" },
                },
          data: {
            status: eventType === "card.issued" ? "ACTIVE" : "FAILED",
          },
        });

        if (eventType === "card.failed") {
          // VIBED refunds a failed/cancelled card's top-ups to its API balance.
          await tx.topUp.updateMany({
            where: {
              cardId: card.id,
              status: { in: ["PENDING", "COMPLETED"] },
            },
            data: { status: "REVERSED" },
          });
        }

        await tx.webhookEvent.update({
          where: { id: event.id },
          data: {
            organizationId: card.organizationId,
            status: "PROCESSED",
            processedAt: new Date(),
            errorMessage: null,
          },
        });
      });

      return Response.json({
        received: true,
        processed: true,
        eventType,
      });
    }

    if (eventType === "topup.completed" || eventType === "topup.failed") {
      const reference = topUpReference(data);
      const providerCardId = stringField(data.card_id);

      let topup = reference
        ? await prisma.topUp.findUnique({
            where: { providerReference: reference },
          })
        : null;

      if (topup && providerCardId) {
        const linkedCard = topup.cardId
          ? await prisma.card.findUnique({
              where: { id: topup.cardId },
              select: { providerCardId: true },
            })
          : null;

        if (linkedCard?.providerCardId !== providerCardId) {
          topup = null;
        }
      }

      if (!topup && !reference && providerCardId) {
        const card = await prisma.card.findUnique({
          where: { providerCardId },
          select: { id: true },
        });

        if (card) {
          const pending = await prisma.topUp.findMany({
            where: {
              cardId: card.id,
              status: "PENDING",
            },
            orderBy: { createdAt: "asc" },
            take: 2,
          });

          if (canUseUniquePendingTopUpFallback(null, pending.length)) {
            topup = pending[0];
          }
        }
      }

      if (!topup) {
        await leaveForRetry(
          event.id,
          "Top-up could not be matched unambiguously; awaiting retry.",
        );

        return Response.json(
          { error: "Top-up could not be matched safely; retry this event." },
          { status: 503 },
        );
      }

      const incomingStatus =
        eventType === "topup.completed" ? "COMPLETED" : "FAILED";

      await prisma.$transaction(async (tx) => {
        await tx.topUp.updateMany({
          where: {
            id: topup.id,
            status: "PENDING",
          },
          data: {
            status: resolveTopUpStatus("PENDING", incomingStatus),
            ...(reference && !topup.providerReference
              ? { providerReference: reference }
              : {}),
          },
        });

        await tx.webhookEvent.update({
          where: { id: event.id },
          data: {
            organizationId: topup.organizationId,
            status: "PROCESSED",
            processedAt: new Date(),
            errorMessage: null,
          },
        });
      });

      return Response.json({
        received: true,
        processed: true,
        eventType,
      });
    }

    if (eventType === "card.transaction") {
      const transaction = isObject(data.transaction)
        ? data.transaction
        : data;

      const providerTransactionId = stringField(
        transaction.id ??
        transaction.transaction_id ??
        transaction.provider_transaction_id ??
        data.transaction_id ??
        data.id,
      );

      const providerCardId = stringField(
        transaction.card_id ?? data.card_id,
      );

      const amount = parseProviderAmount(
        transaction.amount_usd ?? transaction.amount,
      );

      const status = mapTransactionStatus(
        transaction.status ?? data.status,
        transaction.outcome ?? data.outcome,
        transaction.type ?? transaction.kind ?? data.transaction_type,
      );

      if (!providerTransactionId || !providerCardId || !amount || !status) {
        await leaveForRetry(
          event.id,
          "Transaction is missing a stable ID, card ID, valid amount or supported status.",
        );

        return Response.json(
          { error: "Transaction data is incomplete; retry this event." },
          { status: 503 },
        );
      }

      const card = await prisma.card.findUnique({
        where: { providerCardId },
        select: {
          id: true,
          organizationId: true,
          projectId: true,
        },
      });

      if (!card) {
        await leaveForRetry(
          event.id,
          "Transaction card not matched yet; awaiting provider retry.",
        );

        return Response.json(
          { error: "Transaction card not matched; retry this event." },
          { status: 503 },
        );
      }

      const currency = (
        stringField(transaction.currency ?? data.currency) ?? "USD"
      ).toUpperCase();

      if (!/^[A-Z]{3}$/.test(currency)) {
        await leaveForRetry(event.id, "Transaction currency is invalid.");

        return Response.json(
          { error: "Transaction currency is invalid; retry this event." },
          { status: 503 },
        );
      }

      const merchantName = stringField(
        transaction.merchant ??
        transaction.description ??
        transaction.merchant_name,
      );

      const merchantCategory = stringField(
        transaction.merchant_category ??
        transaction.category,
      );

      const reference = stringField(
        transaction.reference ??
        transaction.reference_id,
      );

      const occurredAt = dateField(
        transaction.date ??
        transaction.occurred_at ??
        transaction.created_at ??
        body.created_at,
      );

      await prisma.$transaction(async (tx) => {
        const existing = await tx.cardTransaction.findUnique({
          where: { providerTransactionId },
        });

        if (
          existing &&
          (existing.organizationId !== card.organizationId ||
            (existing.cardId !== null && existing.cardId !== card.id))
        ) {
          throw new Error(
            "Provider transaction ID is already linked to another card or organization.",
          );
        }

        if (existing) {
          const nextStatus = canAdvanceTransactionStatus(
            existing.status,
            status,
          )
            ? status
            : existing.status;

          await tx.cardTransaction.update({
            where: { id: existing.id },
            data: {
              status: nextStatus,
              amount,
              currency,
              merchantName: merchantName ?? existing.merchantName,
              merchantCategory:
                merchantCategory ?? existing.merchantCategory,
              reference: reference ?? existing.reference,
              occurredAt: occurredAt ?? existing.occurredAt,
              rawMetadata: safePayload,
            },
          });
        } else {
          await tx.cardTransaction.create({
            data: {
              organizationId: card.organizationId,
              cardId: card.id,
              projectId: card.projectId,
              providerTransactionId,
              merchantName,
              merchantCategory,
              amount,
              currency,
              status,
              reference,
              occurredAt,
              rawMetadata: safePayload,
            },
          });
        }

        await tx.webhookEvent.update({
          where: { id: event.id },
          data: {
            organizationId: card.organizationId,
            status: "PROCESSED",
            processedAt: new Date(),
            errorMessage: null,
          },
        });
      });

      return Response.json({
        received: true,
        processed: true,
        eventType,
        providerTransactionId,
      });
    }

    if (eventType === "card.otp" || eventType === "balance.low") {
      // OTP values are intentionally redacted and never stored or logged.
      await markProcessed(event.id);
      return Response.json({ received: true, processed: true });
    }

    // Do not pretend that unsupported event types were reconciled.
    await leaveForRetry(
      event.id,
      `Awaiting reconciliation implementation for ${eventType}.`,
    );

    return Response.json(
      {
        received: true,
        processed: false,
        eventType,
      },
      { status: 202 },
    );
  } catch {
    return Response.json(
      { error: "Webhook processing failed; provider may retry." },
      { status: 503 },
    );
  }
}
