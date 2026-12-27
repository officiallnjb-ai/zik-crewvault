import { NextResponse } from "next/server";
import { z } from "zod";
import {
  consumeAuthRateLimit,
  createSession,
  getRequestIp,
  hasSameOrigin,
  verifyPassword,
} from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const schema = z.object({
  email: z.string().trim().email().max(254),
  password: z.string().min(1).max(128),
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
        { error: "Invalid email or password." },
        { status: 400 }
      );
    }

    const email = body.data.email.toLowerCase();
    const ip = getRequestIp(request);

    const [ipAllowed, emailAllowed] = await Promise.all([
      consumeAuthRateLimit(`login:ip:${ip}`),
      consumeAuthRateLimit(`login:email:${email}`),
    ]);

    if (!ipAllowed || !emailAllowed) {
      return NextResponse.json(
        { error: "Too many login attempts. Please try again later." },
        { status: 429 }
      );
    }

    const user = await prisma.user.findUnique({
      where: { email },
      select: {
        id: true,
        email: true,
        name: true,
        passwordHash: true,
      },
    });

    const valid = user
      ? await verifyPassword(body.data.password, user.passwordHash)
      : false;

    if (!user || !valid) {
      return NextResponse.json(
        { error: "Invalid email or password." },
        { status: 401 }
      );
    }

    await createSession(user.id);

    return NextResponse.json({
      message: "Login successful.",
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
      },
    });
  } catch (error) {
    console.error("Login failed:", error);

    return NextResponse.json(
      { error: "Login could not be completed." },
      { status: 500 }
    );
  }
}
