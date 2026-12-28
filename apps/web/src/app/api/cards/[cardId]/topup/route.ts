import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getCurrentUser, hasSameOrigin } from "@/lib/auth";
import { authorizeOrganizationAction } from "@/lib/authorization";
import { VibedError, vibedRequest } from "@/lib/vibed";

const topupSchema = z.object({
  organizationId: z.string().min(1).max(128),
  amount: z.number().finite().positive().max(1000000)
    .refine((value) => Math.round(value * 100) === value * 100, "Amount must have no more than two decimal places."),
});

function denied(reason: string, status = 403) {
  return NextResponse.json({ error: reason }, { status });
}

function ambiguousProviderError(error: VibedError) {
  return error.status === 408 || error.status === 409 ||
    error.status === 425 || error.status === 429 || error.status >= 500;
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ cardId: string }> },
) {
  if (!hasSameOrigin(request)) return denied("Invalid origin.", 403);

  const user = await getCurrentUser();
  if (!user) return denied("Unauthorized", 401);

  const { cardId } = await context.params;
  const parsed = topupSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid top-up details.", details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const { organizationId, amount } = parsed.data;
  const access = await authorizeOrganizationAction(organizationId, "cards:manage");
  if (!access.allowed) return denied(access.reason);
  if (access.access.role !== "OWNER") {
    return denied("Only the organization owner can top up cards.");
  }

  const idempotencyKey = request.headers.get("idempotency-key");
  if (!idempotencyKey || !/^[a-zA-Z0-9_-]{12,128}$/.test(idempotencyKey)) {
    return denied("A valid Idempotency-Key header is required.", 400);
  }

  const card = await prisma.card.findFirst({
    where: { id: cardId, organizationId, provider: "VIBED" },
    select: { id: true, providerCardId: true, type: true, status: true },
  });
  if (!card) return denied("Card not found.", 404);
  if (!card.providerCardId || card.status === "FAILED" || card.status === "TERMINATED") {
    return denied("This card is not ready for top-ups.", 409);
  }

  let topup = await prisma.topUp.findFirst({
    where: { organizationId, idempotencyKey },
  });

  if (topup) {
    if (topup.cardId !== card.id || Number(topup.amount) !== amount) {
      return denied("This idempotency key was already used for different top-up details.", 409);
    }
    return NextResponse.json({
      topup: {
        id: topup.id, cardId: topup.cardId, amount: topup.amount,
        currency: topup.currency, status: topup.status, createdAt: topup.createdAt,
      },
      message: "Existing top-up request returned. Check its provider status before retrying.",
    }, { status: topup.status === "COMPLETED" ? 200 : 202 });
  }

  // Only one unresolved top-up per card is allowed. This makes a
  // topup.completed/topup.failed webhook without a provider reference
  // safely matchable to exactly one pending local operation.
  const pendingTopup = await prisma.topUp.findFirst({
    where: {
      cardId: card.id,
      organizationId,
      status: "PENDING",
    },
    select: { id: true, amount: true },
  });

  if (pendingTopup) {
    return NextResponse.json(
      {
        error: "A top-up for this card is already processing.",
        topupId: pendingTopup.id,
        status: "PENDING",
      },
      { status: 409 },
    );
  }

  // Failed attempts do not count as a successful first top-up.
  const previousTopups = await prisma.topUp.count({
    where: {
      cardId: card.id,
      organizationId,
      status: { not: "FAILED" },
    },
  });
  const minimum = card.type === "ONLINE_ONLY"
    ? 5
    : previousTopups === 0 ? 10 : 9;

  if (amount < minimum) {
    return denied(`The minimum top-up for this card is $${minimum}.`, 400);
  }

  // Persist before contacting VIBED so ambiguous outcomes remain reconcilable.
  topup = await prisma.topUp.create({
    data: {
      organizationId,
      cardId: card.id,
      amount,
      currency: "USD",
      status: "PENDING",
      idempotencyKey,
    },
  });

  try {
    const result = await vibedRequest<{
      card_id?: string;
      amount_usd?: number;
      charged_usd?: number;
      status?: string;
      id?: string;
      reference?: string;
      topup_id?: string;
      balance_usd?: number;
    }>(`/cards/${encodeURIComponent(card.providerCardId)}/topup`, {
      method: "POST",
      idempotencyKey: `crewvault-topup-${topup.id}`,
      body: { amount },
    });

    const completed = result.status === "completed";
    const updated = await prisma.topUp.update({
      where: { id: topup.id },
      data: {
        providerReference: result.id ?? result.reference ?? result.topup_id ?? undefined,
        status: completed ? "COMPLETED" : "PENDING",
      },
      select: {
        id: true, cardId: true, amount: true, currency: true,
        status: true, createdAt: true,
      },
    });

    await prisma.auditEvent.create({
      data: {
        organizationId,
        actorId: access.access.membershipId,
        action: "VIBED_CARD_TOPUP_REQUESTED",
        entityType: "TopUp",
        entityId: topup.id,
        after: { cardId: card.id, amount, status: updated.status },
      },
    });

    return NextResponse.json({
      topup: updated,
      chargedUsd: result.charged_usd ?? null,
      providerBalanceUsd: result.balance_usd ?? null,
      message: completed
        ? "Top-up completed."
        : "Top-up is processing. Final confirmation will arrive through a webhook.",
    }, { status: completed ? 200 : 202 });
  } catch (error) {
    if (error instanceof VibedError && !ambiguousProviderError(error)) {
      await prisma.topUp.update({
        where: { id: topup.id },
        data: { status: "FAILED" },
      });
      return NextResponse.json(
        { error: "VIBED rejected the top-up.", code: error.code, topupId: topup.id },
        { status: error.status },
      );
    }

    console.error("VIBED top-up could not be confirmed; local top-up remains pending.", {
      topupId: topup.id,
      status: error instanceof VibedError ? error.status : undefined,
    });

    return NextResponse.json({
      error: "Top-up could not be confirmed. The request remains pending; do not create another request.",
      topupId: topup.id,
      status: "PENDING",
    }, { status: 202 });
  }
}
