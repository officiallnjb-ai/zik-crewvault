import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getCurrentUser, hasSameOrigin } from "@/lib/auth";
import { authorizeOrganizationAction } from "@/lib/authorization";

const updateSchema = z.object({
  organizationId: z.string().min(1),
  name: z.string().trim().min(2).max(100),
  currency: z.string().trim().length(3).regex(/^[A-Za-z]{3}$/),
});

export async function GET(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const organizationId = request.nextUrl.searchParams.get("organizationId");
  if (!organizationId) return NextResponse.json({ error: "Organization required" }, { status: 400 });

  const access = await authorizeOrganizationAction(organizationId, "projects:read");
  if (!access.allowed) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const organization = await prisma.organization.findUnique({
    where: { id: organizationId },
    select: { id: true, name: true, slug: true, currency: true, createdAt: true },
  });

  if (!organization) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({ organization });
}

export async function PATCH(request: NextRequest) {
  if (!hasSameOrigin(request)) return NextResponse.json({ error: "Invalid origin" }, { status: 403 });

  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const parsed = updateSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid input", details: parsed.error.flatten() }, { status: 400 });

  const { organizationId, name, currency } = parsed.data;
  const access = await authorizeOrganizationAction(organizationId, "organization:manage");
  if (!access.allowed || access.access?.role !== "OWNER") return NextResponse.json({ error: "Only the owner can update organization settings" }, { status: 403 });

  const result = await prisma.$transaction(async (tx) => {
    const before = await tx.organization.findUnique({ where: { id: organizationId } });
    if (!before) throw new Error("ORGANIZATION_NOT_FOUND");

    const updated = await tx.organization.update({
      where: { id: organizationId },
      data: { name, currency: currency.toUpperCase() },
    });

    await tx.auditEvent.create({
      data: {
        organizationId,
        actorId: access.access!.membershipId,
        action: "ORGANIZATION_UPDATED",
        entityType: "Organization",
        entityId: organizationId,
        before: { name: before.name, currency: before.currency },
        after: { name: updated.name, currency: updated.currency },
      },
    });
    return updated;
  }).catch((error) => {
    if (error instanceof Error && error.message === "ORGANIZATION_NOT_FOUND") return null;
    throw error;
  });

  if (!result) return NextResponse.json({ error: "Organization not found" }, { status: 404 });
  return NextResponse.json({ organization: result });
}
