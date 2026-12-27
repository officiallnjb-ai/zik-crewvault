import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getCurrentUser, hasSameOrigin } from "@/lib/auth";
import { authorizeOrganizationAction } from "@/lib/authorization";

const schema = z.object({
  organizationId: z.string().min(1),
  membershipId: z.string().min(1),
  role: z.enum(["ADMIN", "MANAGER", "FINANCE", "EMPLOYEE", "VIEWER"]).optional(),
  status: z.enum(["ACTIVE", "SUSPENDED"]).optional(),
}).refine((v) => v.role !== undefined || v.status !== undefined);

function denied() {
  return NextResponse.json({ error: "Insufficient permissions" }, { status: 403 });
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

  const members = await prisma.membership.findMany({
    where: { organizationId },
    select: {
      id: true,
      role: true,
      status: true,
      joinedAt: true,
      createdAt: true,
      user: { select: { id: true, name: true, email: true } },
    },
    orderBy: { createdAt: "asc" },
  });

  return NextResponse.json({ members });
}

export async function PATCH(request: NextRequest) {
  if (!hasSameOrigin(request)) {
    return NextResponse.json({ error: "Invalid origin" }, { status: 403 });
  }

  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid input" }, { status: 400 });
  }

  const { organizationId, membershipId, role, status } = parsed.data;
  const access = await authorizeOrganizationAction(organizationId, "members:manage");

  if (!access.allowed || !["OWNER", "ADMIN"].includes(access.access!.role)) {
    return denied();
  }

  const actorRole = access.access!.role;
  const actorId = access.access!.membershipId;

  if (membershipId === actorId && role !== undefined) {
    return NextResponse.json(
      { error: "You cannot change your own role" },
      { status: 403 },
    );
  }

  const result = await prisma.$transaction(async (tx) => {
    const target = await tx.membership.findFirst({
      where: { id: membershipId, organizationId },
    });

    if (!target) return { error: "Member not found", status: 404 };
    if (target.role === "OWNER") {
      return { error: "The original owner is protected", status: 403 };
    }

    if (actorRole === "ADMIN" && (target.role === "ADMIN" || role === "ADMIN")) {
      return {
        error: "Only the owner can change administrator roles",
        status: 403,
      };
    }

    const updated = await tx.membership.updateMany({
      where: {
        id: membershipId,
        organizationId,
        role: { not: "OWNER" },
      },
      data: {
        ...(role !== undefined ? { role } : {}),
        ...(status !== undefined
          ? {
              status,
              ...(status === "ACTIVE" && !target.joinedAt
                ? { joinedAt: new Date() }
                : {}),
            }
          : {}),
      },
    });

    if (updated.count !== 1) {
      return { error: "Member could not be updated", status: 409 };
    }

    const member = await tx.membership.findFirstOrThrow({
      where: { id: membershipId, organizationId },
      select: {
        id: true,
        role: true,
        status: true,
        joinedAt: true,
        user: { select: { id: true, name: true, email: true } },
      },
    });

    await tx.auditEvent.create({
      data: {
        organizationId,
        actorId,
        action: "MEMBERSHIP_UPDATED",
        entityType: "Membership",
        entityId: membershipId,
        before: { role: target.role, status: target.status },
        after: { role: member.role, status: member.status },
      },
    });

    return { member };
  });

  if ("error" in result) {
    return NextResponse.json(
      { error: result.error },
      { status: result.status },
    );
  }

  return NextResponse.json({ membership: result.member });
}

export async function DELETE(request: NextRequest) {
  if (!hasSameOrigin(request)) {
    return NextResponse.json({ error: "Invalid origin" }, { status: 403 });
  }

  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const organizationId = request.nextUrl.searchParams.get("organizationId");
  const membershipId = request.nextUrl.searchParams.get("membershipId");

  if (!organizationId || !membershipId) {
    return NextResponse.json(
      { error: "Organization and member are required" },
      { status: 400 },
    );
  }

  const access = await authorizeOrganizationAction(organizationId, "members:manage");
  if (!access.allowed || !["OWNER", "ADMIN"].includes(access.access!.role)) {
    return denied();
  }

  if (membershipId === access.access!.membershipId) {
    return NextResponse.json(
      { error: "You cannot remove your own membership" },
      { status: 403 },
    );
  }

  const result = await prisma.$transaction(async (tx) => {
    const target = await tx.membership.findFirst({
      where: { id: membershipId, organizationId },
      select: {
        id: true,
        role: true,
        status: true,
        user: { select: { email: true } },
      },
    });

    if (!target) return { error: "Member not found", status: 404 };
    if (target.role === "OWNER") {
      return { error: "The original owner cannot be removed", status: 403 };
    }

    if (access.access!.role === "ADMIN" && target.role === "ADMIN") {
      return {
        error: "Only the owner can remove an administrator",
        status: 403,
      };
    }

    const removed = await tx.membership.deleteMany({
      where: {
        id: membershipId,
        organizationId,
        role: { not: "OWNER" },
      },
    });

    if (removed.count !== 1) {
      return { error: "Member could not be removed", status: 409 };
    }

    await tx.auditEvent.create({
      data: {
        organizationId,
        actorId: access.access!.membershipId,
        action: "MEMBERSHIP_REMOVED",
        entityType: "Membership",
        entityId: target.id,
        before: {
          role: target.role,
          status: target.status,
          email: target.user.email,
        },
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
