import { createHash, randomBytes } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser, hasSameOrigin } from "@/lib/auth";
import { emailIsConfigured, sendInvitationVerificationEmail } from "@/lib/email";

export async function POST(request: NextRequest) {
  if (!hasSameOrigin(request)) return NextResponse.json({ error: "Invalid origin." }, { status: 403 });
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  const body = await request.json().catch(() => null) as { token?: string } | null;
  const token = body?.token ?? "";
  if (token.length < 30 || token.length > 200) return NextResponse.json({ error: "Invalid invitation." }, { status: 400 });
  if (user.emailVerifiedAt) return NextResponse.json({ error: "Your email is already verified. Accept the invitation." }, { status: 409 });
  if (!emailIsConfigured()) return NextResponse.json({ error: "Email verification is not configured yet." }, { status: 503 });
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const invitation = await prisma.organizationInvitation.findUnique({ where: { tokenHash }, select: { id: true, email: true, expiresAt: true, acceptedAt: true, revokedAt: true, organization: { select: { name: true } } } });
  if (!invitation || invitation.email.toLowerCase() !== user.email.toLowerCase() || invitation.acceptedAt || invitation.revokedAt || invitation.expiresAt <= new Date()) return NextResponse.json({ error: "Invitation is invalid or belongs to a different email." }, { status: 403 });
  const raw = randomBytes(32).toString("base64url");
  const hash = createHash("sha256").update(raw).digest("hex");
  await prisma.emailVerificationToken.deleteMany({ where: { userId: user.id, invitationId: invitation.id, consumedAt: null } });
  await prisma.emailVerificationToken.create({ data: { userId: user.id, invitationId: invitation.id, tokenHash: hash, expiresAt: new Date(Date.now() + 30 * 60 * 1000) } });
  const origin = process.env.APP_ORIGIN!;
  const delivery = await sendInvitationVerificationEmail({ to: user.email, organization: invitation.organization.name, url: `${origin}/api/organization/invitations/verify?token=${raw}` });
  if (delivery.status !== "SENT") {
    await prisma.emailVerificationToken.deleteMany({ where: { tokenHash: hash } });
    return NextResponse.json({ error: "Verification email could not be sent." }, { status: 503 });
  }
  return NextResponse.json({ message: `Verification email sent to ${user.email}.` });
}
