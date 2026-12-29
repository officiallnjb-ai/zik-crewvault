import { createHash } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getCurrentUser, hasSameOrigin } from "@/lib/auth";

const schema = z.object({ token: z.string().min(30).max(200) });

export async function POST(request: NextRequest) {
  if (!hasSameOrigin(request)) {
    return NextResponse.json({ error: "Invalid origin" }, { status: 403 });
  }

  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Sign in before accepting an invitation" }, { status: 401 });
  }

  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid invitation" }, { status: 400 });
  }

  if (!user.emailVerifiedAt) return NextResponse.json({ error: "Verify your email before accepting this invitation." }, { status: 403 });

  const tokenHash = createHash("sha256").update(parsed.data.token).digest("hex");

  try {
    const result = await prisma.$transaction(async (tx) => {
      const invitation = await tx.organizationInvitation.findUnique({
        where: { tokenHash },
        select: {
          id: true,
          organizationId: true,
          email: true,
          role: true,
          expiresAt: true,
          acceptedAt: true,
          revokedAt: true,
          organization: {
            select: { id: true, name: true, slug: true, currency: true },
          },
        },
      });

      if (
        !invitation ||
        invitation.acceptedAt ||
        invitation.revokedAt ||
        invitation.expiresAt <= new Date()
      ) {
        return { error: "Invitation is invalid, expired, or already used", status: 400 };
      }

      if (invitation.email.toLowerCase() !== user.email.toLowerCase()) {
        return { error: "This invitation belongs to a different email address", status: 403 };
      }

      const existing = await tx.membership.findUnique({
        where: {
          organizationId_userId: {
            organizationId: invitation.organizationId,
            userId: user.id,
          },
        },
        select: { id: true },
      });

      if (existing) {
        return { error: "You already have membership in this organization", status: 409 };
      }

      // Only one concurrent request can claim this invitation.
      const claimed = await tx.organizationInvitation.updateMany({
        where: {
          id: invitation.id,
          tokenHash,
          acceptedAt: null,
          revokedAt: null,
          expiresAt: { gt: new Date() },
        },
        data: { acceptedAt: new Date() },
      });

      if (claimed.count !== 1) {
        return { error: "Invitation is no longer available", status: 409 };
      }

      const membership = await tx.membership.create({
        data: {
          organizationId: invitation.organizationId,
          userId: user.id,
          role: invitation.role,
          status: "ACTIVE",
          joinedAt: new Date(),
        },
      });

      await tx.auditEvent.create({
        data: {
          organizationId: invitation.organizationId,
          actorId: membership.id,
          action: "INVITATION_ACCEPTED",
          entityType: "Membership",
          entityId: membership.id,
          after: { role: membership.role, email: user.email },
        },
      });

      return { membership, organization: invitation.organization };
    });

    if ("error" in result) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    return NextResponse.json({
      membership: result.membership,
      organization: result.organization,
    });
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "P2002"
    ) {
      return NextResponse.json(
        { error: "You already have membership in this organization" },
        { status: 409 },
      );
    }
    throw error;
  }
}
