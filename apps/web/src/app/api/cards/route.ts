import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getCurrentUser, hasSameOrigin } from "@/lib/auth";
import { authorizeOrganizationAction } from "@/lib/authorization";
import { VibedError, vibedRequest } from "@/lib/vibed";

const issueSchema = z.object({
  organizationId: z.string().min(1).max(128),
  type: z.enum(["STANDARD", "ONLINE_ONLY"]).default("STANDARD"),
  phone: z.string().trim().regex(/^\\+[1-9]\\d{7,14}$/).optional(),
  displayName: z.string().trim().min(1).max(50).optional(),
});

function denied(reason: string, status = 403) {
  return NextResponse.json({ error: reason }, { status });
}

function ambiguousProviderError(error: VibedError) {
  return error.status === 408 || error.status === 409 ||
    error.status === 425 || error.status === 429 || error.status >= 500;
}

export async function GET(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return denied("Unauthorized", 401);

  const organizationId = request.nextUrl.searchParams.get("organizationId");
  if (!organizationId) return denied("organizationId is required.", 400);

  const access = await authorizeOrganizationAction(organizationId, "cards:manage");
  if (!access.allowed) return denied(access.reason);

  const cards = await prisma.card.findMany({
    where: { organizationId },
    orderBy: { createdAt: "desc" },
    select: {
      id: true, providerCardId: true, type: true, status: true,
      last4: true, brand: true, currency: true, displayName: true,
      projectId: true, assignedToId: true, createdAt: true, updatedAt: true,
        topUps: {
          orderBy: { createdAt: "desc" },
          take: 10,
          select: {
            id: true,
            amount: true,
            currency: true,
            status: true,
            createdAt: true,
          },
        },
        _count: { select: { topUps: true } },
    },
  });

  return NextResponse.json({ cards });
}

export async function POST(request: NextRequest) {
  if (!hasSameOrigin(request)) return denied("Invalid origin.", 403);

  const user = await getCurrentUser();
  if (!user) return denied("Unauthorized", 401);

  const parsed = issueSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid card details.", details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const { organizationId, type, phone, displayName } = parsed.data;
  if (type === "STANDARD" && !phone) {
    return denied("An international-format phone number is required for a standard card.", 400);
  }

  const access = await authorizeOrganizationAction(organizationId, "cards:manage");
  if (!access.allowed) return denied(access.reason);
  if (access.access.role !== "OWNER") {
    return denied("Only the organization owner can issue cards.");
  }

  const idempotencyKey = request.headers.get("idempotency-key");
  if (!idempotencyKey || !/^[a-zA-Z0-9_-]{12,128}$/.test(idempotencyKey)) {
    return denied("A valid Idempotency-Key header is required.", 400);
  }

  let localCard = await prisma.card.findFirst({
    where: { organizationId, idempotencyKey },
  });

  if (localCard) {
    if (localCard.type !== type || localCard.displayName !== (displayName ?? null)) {
      return denied("This idempotency key was already used for different card details.", 409);
    }
    if (localCard.status === "ACTIVE" || localCard.status === "PENDING") {
      return NextResponse.json({
        card: {
          id: localCard.id,
          providerCardId: localCard.providerCardId,
          type: localCard.type,
          status: localCard.status,
          last4: localCard.last4,
          displayName: localCard.displayName,
          createdAt: localCard.createdAt,
        },
        processing: localCard.status === "PENDING",
        message: "Existing card request returned. Check its provider status before starting another request.",
      }, { status: localCard.status === "ACTIVE" ? 200 : 202 });
    }
    return denied("This card request previously failed. Use a new idempotency key after reviewing its status.", 409);
  }

  localCard = await prisma.card.create({
    data: {
      organizationId,
      assignedToId: access.access.membershipId,
      provider: "VIBED",
      type,
      status: "PENDING",
      currency: "USD",
      displayName: displayName ?? null,
      idempotencyKey,
    },
  });

  try {
    const result = await vibedRequest<{
      card?: { id?: string; status?: string; last4?: string; brand?: string };
      processing?: boolean;
      charged_usd?: number;
      balance_usd?: number;
    }>("/cards", {
      method: "POST",
      idempotencyKey: `crewvault-card-${localCard.id}`,
      body: {
        type: type === "ONLINE_ONLY" ? "online" : "standard",
        client_ref: user.id,
        email: user.email,
        ...(displayName ? { name: displayName } : user.name ? { name: user.name.slice(0, 50) } : {}),
        ...(type === "STANDARD" && phone ? { phone } : {}),
      },
    });

    const providerCard = result.card;
    const confirmed = !result.processing && providerCard?.status === "active";

    const card = await prisma.card.update({
      where: { id: localCard.id },
      data: {
        providerCardId: providerCard?.id ?? undefined,
        status: confirmed ? "ACTIVE" : "PENDING",
        last4: providerCard?.last4 ?? undefined,
        brand: providerCard?.brand ?? undefined,
      },
      select: {
        id: true, providerCardId: true, type: true, status: true,
        last4: true, displayName: true, createdAt: true,
      },
    });

    await prisma.auditEvent.create({
      data: {
        organizationId,
        actorId: access.access.membershipId,
        action: "VIBED_CARD_ISSUANCE_REQUESTED",
        entityType: "Card",
        entityId: localCard.id,
        after: { provider: "VIBED", status: card.status, type },
      },
    });

    return NextResponse.json({
      card,
      processing: !confirmed,
      chargedUsd: result.charged_usd ?? null,
      providerBalanceUsd: result.balance_usd ?? null,
      message: confirmed
        ? "Card issued. Its first top-up is still required before activation."
        : "Card issuance is being confirmed by VIBED.",
    }, { status: confirmed ? 201 : 202 });
  } catch (error) {
    if (error instanceof VibedError && !ambiguousProviderError(error)) {
      await prisma.card.update({
        where: { id: localCard.id },
        data: { status: "FAILED" },
      });
      return NextResponse.json(
        { error: "VIBED rejected the card request.", code: error.code, cardId: localCard.id },
        { status: error.status },
      );
    }

    // Keep PENDING on timeouts, network errors, conflicts and server errors.
    // The same local operation and provider idempotency key are reused on retry.
    console.error("VIBED card issuance could not be confirmed; local card remains pending.", {
      cardId: localCard.id,
      status: error instanceof VibedError ? error.status : undefined,
    });

    return NextResponse.json({
      error: "Card issuance could not be confirmed. The request remains pending; do not create another request.",
      cardId: localCard.id,
      status: "PENDING",
    }, { status: 202 });
  }
}
