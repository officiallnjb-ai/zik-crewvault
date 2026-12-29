import { createHash } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function GET(request: NextRequest) {
  const token = request.nextUrl.searchParams.get("token") ?? "";
  if (token.length < 30 || token.length > 200) return NextResponse.json({ error: "Invalid invitation link." }, { status: 400 });
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const invitation = await prisma.organizationInvitation.findUnique({
    where: { tokenHash },
    select: { email: true, role: true, expiresAt: true, acceptedAt: true, revokedAt: true, organization: { select: { name: true } } },
  });
  if (!invitation || invitation.acceptedAt || invitation.revokedAt || invitation.expiresAt <= new Date()) {
    return NextResponse.json({ error: "This invitation is invalid, expired, revoked, or already used." }, { status: 404 });
  }
  return NextResponse.json({ email: invitation.email, role: invitation.role, organization: invitation.organization.name, expiresAt: invitation.expiresAt });
}
