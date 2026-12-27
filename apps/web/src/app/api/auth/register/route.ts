import { NextResponse } from "next/server";
import { randomBytes } from "node:crypto";
import { z } from "zod";
import {
  consumeAuthRateLimit,
  createSession,
  getRequestIp,
  hasSameOrigin,
  hashPassword,
} from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const schema = z.object({
  name: z.string().trim().min(2).max(80),
  email: z.string().trim().email().max(254),
  password: z.string().min(12).max(128),
  organizationName: z.string().trim().min(2).max(100),
});

export async function POST(request: Request) {
  if (!hasSameOrigin(request)) {
    return NextResponse.json(
      { error: "Request origin not allowed." },
      { status: 403 }
    );
  }

  try {
    let rawBody: unknown;

    try {
      rawBody = await request.json();
    } catch {
      return NextResponse.json(
        { error: "Invalid JSON request body." },
        { status: 400 }
      );
    }

    const body = schema.safeParse(rawBody);

    if (!body.success) {
      return NextResponse.json(
        { error: "Please provide a valid name, email, password and organization name. Passwords must contain at least 12 characters." },
        { status: 400 }
      );
    }

    const data = body.data;
    const email = data.email.toLowerCase();
    const ip = getRequestIp(request);

    const [ipAllowed, emailAllowed] = await Promise.all([
      consumeAuthRateLimit(`register:ip:${ip}`),
      consumeAuthRateLimit(`register:email:${email}`),
    ]);

    if (!ipAllowed || !emailAllowed) {
      return NextResponse.json(
        { error: "Too many registration attempts. Please try again later." },
        { status: 429 }
      );
    }

    const passwordHash = await hashPassword(data.password);
    const suffix = randomBytes(4).toString("hex");
    const baseSlug = data.organizationName
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 50) || "organization";

    const result = await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          name: data.name,
          email,
          passwordHash,
        },
      });

      const organization = await tx.organization.create({
        data: {
          name: data.organizationName,
          slug: `${baseSlug}-${suffix}`,
        },
      });

      const membership = await tx.membership.create({
        data: {
          userId: user.id,
          organizationId: organization.id,
          role: "OWNER",
          status: "ACTIVE",
          joinedAt: new Date(),
        },
      });

      await tx.auditEvent.create({
        data: {
          organizationId: organization.id,
          actorId: membership.id,
          action: "ACCOUNT_REGISTERED",
          entityType: "Organization",
          entityId: organization.id,
          metadata: {
            userId: user.id,
          },
        },
      });

      return {
        id: user.id,
        email: user.email,
        name: user.name,
        organization: {
          id: organization.id,
          name: organization.name,
          slug: organization.slug,
          role: membership.role,
        },
      };
    });

    await createSession(result.id);

    return NextResponse.json(
      {
        message: "Account created successfully.",
        user: result,
      },
      { status: 201 }
    );
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "P2002"
    ) {
      return NextResponse.json(
        { error: "An account with this email already exists." },
        { status: 409 }
      );
    }

    console.error("Registration failed:", error);

    return NextResponse.json(
      { error: "Registration could not be completed." },
      { status: 500 }
    );
  }
}
