import { randomBytes, createHash } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getCurrentUser, hasSameOrigin } from "@/lib/auth";
import { authorizeOrganizationAction } from "@/lib/authorization";
import { sendInvitationEmail } from "@/lib/email";

const schema = z.object({
  organizationId: z.string().min(1),
  email: z.string().email().max(254),
  role: z.enum(["ADMIN", "MANAGER", "FINANCE", "EMPLOYEE", "VIEWER"]),
});

function denied() {
  return NextResponse.json({ error: "Insufficient permissions" }, { status: 403 });
}

function validOrigin() {
  const origin = process.env.APP_ORIGIN;
  if (!origin) return null;

  try {
    const parsed = new URL(origin);
    if (parsed.protocol !== "https:" && parsed.hostname !== "localhost") {
      return null;
    }
    return parsed.origin;
  } catch {
    return null;
  }
}

export async function GET(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const organizationId = request.nextUrl.searchParams.get("organizationId");
  if (!organizationId) {
    return NextResponse.json({ error: "Organization required" }, { status: 400 });
  }

  const access = await authorizeOrganizationAction(organizationId, "members:manage");
  if (!access.allowed || !["OWNER", "ADMIN"].includes(access.access!.role)) {
    return denied();
  }

  const invitations = await prisma.organizationInvitation.findMany({
    where: {
      organizationId,
      acceptedAt: null,
      revokedAt: null,
      expiresAt: { gt: new Date() },
    },
    select: {
      id: true,
      email: true,
      role: true,
      expiresAt: true,
      createdAt: true,
      deliveryStatus: true,
      deliveredAt: true,
      deliveryError: true,
    },
    orderBy: { createdAt: "desc" },
  });

  return NextResponse.json({ invitations });
}

export async function POST(request: NextRequest) {
  if (!hasSameOrigin(request)) {
    return NextResponse.json({ error: "Invalid origin" }, { status: 403 });
  }

  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid input" }, { status: 400 });
  }

  const origin = validOrigin();
  if (!origin) {
    return NextResponse.json(
      { error: "Application origin is missing or invalid" },
      { status: 500 },
    );
  }

  const { organizationId, role } = parsed.data;
  const email = parsed.data.email.trim().toLowerCase();

  const access = await authorizeOrganizationAction(organizationId, "members:manage");
  if (!access.allowed || !["OWNER", "ADMIN"].includes(access.access!.role)) {
    return denied();
  }

  if (access.access!.role === "ADMIN" && role === "ADMIN") {
    return NextResponse.json(
      { error: "Only the owner can invite administrators" },
      { status: 403 },
    );
  }

  const existingUser = await prisma.user.findUnique({
    where: { email },
    select: { id: true },
  });

  if (existingUser) {
    const existingMembership = await prisma.membership.findUnique({
      where: {
        organizationId_userId: {
          organizationId,
          userId: existingUser.id,
        },
      },
      select: { id: true },
    });

    if (existingMembership) {
      return NextResponse.json(
        { error: "This user already belongs to the organization" },
        { status: 409 },
      );
    }
  }

  const pending = await prisma.organizationInvitation.findFirst({
    where: {
      organizationId,
      email,
      acceptedAt: null,
      revokedAt: null,
      expiresAt: { gt: new Date() },
    },
    select: { id: true },
  });

  if (pending) {
    return NextResponse.json(
      { error: "A pending invitation already exists for this email" },
      { status: 409 },
    );
  }

  const rawToken = randomBytes(32).toString("base64url");
  const tokenHash = createHash("sha256").update(rawToken).digest("hex");
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

  try {
    const invitation = await prisma.$transaction(async (tx) => {
      const created = await tx.organizationInvitation.create({
        data: {
          organizationId,
          invitedByMembershipId: access.access!.membershipId,
          email,
          role,
          tokenHash,
          expiresAt,
        },
      });

      await tx.auditEvent.create({
        data: {
          organizationId,
          actorId: access.access!.membershipId,
          action: "MEMBER_INVITED",
          entityType: "OrganizationInvitation",
          entityId: created.id,
          after: { email, role, expiresAt: expiresAt.toISOString() },
        },
      });

      return created;
    });

    const invitationUrl = `${origin}/invite/accept?token=${rawToken}`;
    const delivery = await sendInvitationEmail({ to: email, organization: (await prisma.organization.findUniqueOrThrow({ where: { id: organizationId }, select: { name: true } })).name, role, url: invitationUrl });
    await prisma.organizationInvitation.update({ where: { id: invitation.id }, data: { deliveryStatus: delivery.status, deliveryMessageId: delivery.messageId ?? null, deliveryError: delivery.error ?? null, deliveredAt: delivery.status === "SENT" ? new Date() : null } });
    return NextResponse.json({ invitation: { id: invitation.id, email, role, expiresAt: invitation.expiresAt }, invitationUrl, delivery: delivery.status, deliveryError: delivery.error ?? null }, { status: 201 });
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "P2002"
    ) {
      return NextResponse.json(
        { error: "An invitation or membership already exists" },
        { status: 409 },
      );
    }
    throw error;
  }
}

export async function DELETE(request: NextRequest) {
  if (!hasSameOrigin(request)) {
    return NextResponse.json({ error: "Invalid origin" }, { status: 403 });
  }

  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const organizationId = request.nextUrl.searchParams.get("organizationId");
  const invitationId = request.nextUrl.searchParams.get("invitationId");

  if (!organizationId || !invitationId) {
    return NextResponse.json(
      { error: "Organization and invitation are required" },
      { status: 400 },
    );
  }

  const access = await authorizeOrganizationAction(organizationId, "members:manage");
  if (!access.allowed || !["OWNER", "ADMIN"].includes(access.access!.role)) {
    return denied();
  }

  const result = await prisma.$transaction(async (tx) => {
    const invitation = await tx.organizationInvitation.findFirst({
      where: {
        id: invitationId,
        organizationId,
        acceptedAt: null,
        revokedAt: null,
      },
      select: { id: true, email: true, role: true },
    });

    if (!invitation) {
      return { error: "Pending invitation not found", status: 404 };
    }

    if (access.access!.role === "ADMIN" && invitation.role === "ADMIN") {
      return {
        error: "Only the owner can revoke administrator invitations",
        status: 403,
      };
    }

    const revoked = await tx.organizationInvitation.updateMany({
      where: {
        id: invitation.id,
        organizationId,
        acceptedAt: null,
        revokedAt: null,
      },
      data: { revokedAt: new Date() },
    });

    if (revoked.count !== 1) {
      return { error: "Invitation is no longer pending", status: 409 };
    }

    await tx.auditEvent.create({
      data: {
        organizationId,
        actorId: access.access!.membershipId,
        action: "INVITATION_REVOKED",
        entityType: "OrganizationInvitation",
        entityId: invitation.id,
        before: { email: invitation.email, role: invitation.role },
      },
    });

    return { success: true };
  });

  if ("error" in result) {
    return NextResponse.json(
      { error: result.error },
      { status: result.status },
    );
  }

  return NextResponse.json({ success: true });
}
