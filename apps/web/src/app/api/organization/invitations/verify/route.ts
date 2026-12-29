import { createHash } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { createSession } from "@/lib/auth";

export async function GET(request: NextRequest) {
  const token = request.nextUrl.searchParams.get("token") ?? "";
  if (token.length < 30 || token.length > 200) return NextResponse.redirect(new URL("/invite/accept?error=invalid-verification", request.url));
  const tokenHash = createHash("sha256").update(token).digest("hex");
  try {
    const result = await prisma.$transaction(async (tx) => {
      const verification = await tx.emailVerificationToken.findUnique({ where: { tokenHash }, include: { user: true, invitation: { include: { organization: true } } } });
      const now = new Date();
      if (!verification || verification.consumedAt || verification.expiresAt <= now) return null;
      const invitation = verification.invitation;
      if (invitation.acceptedAt || invitation.revokedAt || invitation.expiresAt <= now || invitation.email.toLowerCase() !== verification.user.email.toLowerCase()) return null;
      const claimed = await tx.organizationInvitation.updateMany({ where: { id: invitation.id, acceptedAt: null, revokedAt: null, expiresAt: { gt: now } }, data: { acceptedAt: now } });
      if (claimed.count !== 1) return null;
      await tx.user.update({ where: { id: verification.userId }, data: { emailVerifiedAt: now } });
      const membership = await tx.membership.create({ data: { userId: verification.userId, organizationId: invitation.organizationId, role: invitation.role, status: "ACTIVE", joinedAt: now } });
      await tx.emailVerificationToken.update({ where: { id: verification.id }, data: { consumedAt: now } });
      await tx.emailVerificationToken.deleteMany({ where: { userId: verification.userId, invitationId: invitation.id, id: { not: verification.id } } });
      await tx.auditEvent.create({ data: { organizationId: invitation.organizationId, actorId: membership.id, action: "INVITATION_ACCEPTED", entityType: "Membership", entityId: membership.id, after: { role: membership.role, email: verification.user.email, emailVerified: true } } });
      return { userId: verification.userId };
    });
    if (!result) return NextResponse.redirect(new URL("/invite/accept?error=invalid-verification", request.url));
    await createSession(result.userId);
    return NextResponse.redirect(new URL("/dashboard?invitation=accepted", request.url));
  } catch (error) {
    if (typeof error === "object" && error !== null && "code" in error && error.code === "P2002") return NextResponse.redirect(new URL("/invite/accept?error=already-member", request.url));
    console.error("Invitation email verification failed:", error);
    return NextResponse.redirect(new URL("/invite/accept?error=verification-failed", request.url));
  }
}
