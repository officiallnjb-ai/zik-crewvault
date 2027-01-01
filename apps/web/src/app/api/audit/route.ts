import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { authorizeOrganizationAction } from "@/lib/authorization";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const organizationId = url.searchParams.get("organizationId") || "";
  const access = await authorizeOrganizationAction(organizationId, "audit:read");
  if (!access.allowed) return NextResponse.json({ error: "Not authorized to view the audit trail." }, { status: 403 });

  const events = await prisma.auditEvent.findMany({
    where: { organizationId },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: 100,
    select: {
      id: true, action: true, entityType: true, entityId: true, before: true, after: true, metadata: true, createdAt: true,
      actor: { select: { role: true, user: { select: { name: true, email: true } } } },
    },
  });
  const visibleEvents = access.access.role === "ADMIN"
    ? events.map((event) => ({ ...event, before: null, after: null, metadata: null }))
    : events;
  return NextResponse.json({ events: visibleEvents });
}
