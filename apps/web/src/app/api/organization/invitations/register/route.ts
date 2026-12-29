import { createHash, randomBytes } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { consumeAuthRateLimit, getRequestIp, hasSameOrigin, hashPassword } from "@/lib/auth";
import { emailIsConfigured, sendInvitationVerificationEmail } from "@/lib/email";

const schema = z.object({ token: z.string().min(30).max(200), name: z.string().trim().min(2).max(80), password: z.string().min(12).max(128) });
export async function POST(request: NextRequest) {
  if (!hasSameOrigin(request)) return NextResponse.json({ error: "Invalid origin." }, { status: 403 });
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Enter your name and a password of at least 12 characters." }, { status: 400 });
  const ip = getRequestIp(request);
  const [ipAllowed, tokenAllowed] = await Promise.all([consumeAuthRateLimit(`invite-register:ip:${ip}`), consumeAuthRateLimit(`invite-register:token:${createHash("sha256").update(parsed.data.token).digest("hex")}`)]);
  if (!ipAllowed || !tokenAllowed) return NextResponse.json({ error: "Too many attempts. Try again later." }, { status: 429 });
  if (!emailIsConfigured()) return NextResponse.json({ error: "Email verification is not configured yet. Ask the organisation owner to try again after email delivery is enabled." }, { status: 503 });
  const tokenHash = createHash("sha256").update(parsed.data.token).digest("hex");
  const invitation = await prisma.organizationInvitation.findUnique({ where: { tokenHash }, select: { id: true, email: true, expiresAt: true, acceptedAt: true, revokedAt: true, organization: { select: { name: true } } } });
  if (!invitation || invitation.acceptedAt || invitation.revokedAt || invitation.expiresAt <= new Date()) return NextResponse.json({ error: "Invitation is invalid or expired." }, { status: 400 });
  const existing = await prisma.user.findUnique({ where: { email: invitation.email }, select: { id: true } });
  if (existing) return NextResponse.json({ error: "An account already exists for this work email. Sign in with that account, then reopen this invitation." }, { status: 409 });
  const rawVerificationToken = randomBytes(32).toString("base64url");
  const verificationHash = createHash("sha256").update(rawVerificationToken).digest("hex");
  const user = await prisma.$transaction(async (tx) => {
    const created = await tx.user.create({ data: { name: parsed.data.name, email: invitation.email, passwordHash: await hashPassword(parsed.data.password) } });
    await tx.emailVerificationToken.create({ data: { userId: created.id, invitationId: invitation.id, tokenHash: verificationHash, expiresAt: new Date(Date.now() + 30 * 60 * 1000) } });
    return created;
  });
  const origin = process.env.APP_ORIGIN!;
  const url = `${origin}/api/organization/invitations/verify?token=${rawVerificationToken}`;
  const delivery = await sendInvitationVerificationEmail({ to: invitation.email, organization: invitation.organization.name, url });
  if (delivery.status !== "SENT") {
    await prisma.$transaction(async (tx) => { await tx.emailVerificationToken.deleteMany({ where: { userId: user.id, invitationId: invitation.id } }); await tx.user.deleteMany({ where: { id: user.id, emailVerifiedAt: null } }); });
    return NextResponse.json({ error: delivery.status === "NOT_CONFIGURED" ? "Email verification is not configured." : "Verification email could not be sent. Please try again." }, { status: 503 });
  }
  return NextResponse.json({ message: `Verification email sent to ${invitation.email}. Open it to activate your employee account and join ${invitation.organization.name}.` }, { status: 201 });
}
