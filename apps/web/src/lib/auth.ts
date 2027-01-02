import {
  createHash,
  randomBytes,
  scrypt,
  timingSafeEqual,
} from "node:crypto";
import { promisify } from "node:util";
import { cookies } from "next/headers";
import { prisma } from "@/lib/prisma";
import { isAllowedRequestOrigin } from "@/lib/request-origin";

const scryptAsync = promisify(scrypt);

const SESSION_COOKIE = "crewvault_session";
const SESSION_DURATION_SECONDS = 60 * 60 * 24 * 30;
const SESSION_DURATION_MS = SESSION_DURATION_SECONDS * 1000;

async function derivePasswordKey(
  password: string,
  salt: string
): Promise<Buffer> {
  const result = await scryptAsync(password, salt, 64);
  return Buffer.from(result as Buffer);
}

export async function hashPassword(
  password: string
): Promise<string> {
  const salt = randomBytes(16).toString("hex");
  const key = await derivePasswordKey(password, salt);

  return `scrypt$${salt}$${key.toString("hex")}`;
}

export async function verifyPassword(
  password: string,
  storedHash: string
): Promise<boolean> {
  try {
    const [algorithm, salt, keyHex] = storedHash.split("$");

    if (
      algorithm !== "scrypt" ||
      !salt ||
      !keyHex ||
      !/^[a-f0-9]{32}$/.test(salt) ||
      !/^[a-f0-9]{128}$/.test(keyHex)
    ) {
      return false;
    }

    const expected = Buffer.from(keyHex, "hex");
    const actual = await derivePasswordKey(password, salt);

    return (
      expected.length === actual.length &&
      timingSafeEqual(expected, actual)
    );
  } catch {
    return false;
  }
}

function hashSessionToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export async function createSession(userId: string): Promise<void> {
  const token = randomBytes(32).toString("base64url");
  const tokenHash = hashSessionToken(token);
  const expiresAt = new Date(Date.now() + SESSION_DURATION_MS);

  await prisma.session.create({
    data: {
      userId,
      tokenHash,
      expiresAt,
    },
  });

  const cookieStore = await cookies();

  cookieStore.set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    expires: expiresAt,
  });
}

export async function getCurrentUser() {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value;

  if (!token || !/^[A-Za-z0-9_-]{40,50}$/.test(token)) {
    return null;
  }

  const tokenHash = hashSessionToken(token);

  const session = await prisma.session.findUnique({
    where: { tokenHash },
    select: {
      id: true,
      expiresAt: true,
      user: {
        select: {
          id: true,
          email: true,
          name: true,
          emailVerifiedAt: true,
          memberships: {
            where: { status: "ACTIVE" },
            select: {
              id: true,
              role: true,
              status: true,
              organization: {
                select: {
                  id: true,
                  name: true,
                  slug: true,
                  currency: true,
                },
              },
            },
          },
        },
      },
    },
  });

  if (!session) {
    return null;
  }

  if (session.expiresAt.getTime() <= Date.now()) {
    await prisma.session.deleteMany({
      where: { id: session.id },
    });

    return null;
  }

  return session.user;
}

export async function destroyCurrentSession(): Promise<void> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value;

  if (token && /^[A-Za-z0-9_-]{40,50}$/.test(token)) {
    await prisma.session.deleteMany({
      where: {
        tokenHash: hashSessionToken(token),
      },
    });
  }

  cookieStore.delete(SESSION_COOKIE);
}

import { createHmac } from "node:crypto";

export async function consumeAuthRateLimit(
  identifier: string
): Promise<boolean> {
  const secret = process.env.AUTH_SECRET;

  if (!secret || secret.length < 64) {
    throw new Error("AUTH_SECRET is missing or invalid.");
  }

  const keyHash = createHmac("sha256", secret)
    .update(identifier)
    .digest("hex");

  await prisma.$executeRaw`
    INSERT INTO "LoginRateLimit"
      ("id", "keyHash", "attempts", "windowStartedAt", "updatedAt")
    VALUES
      (${randomBytes(16).toString("hex")}, ${keyHash}, 1, NOW(), NOW())
    ON CONFLICT ("keyHash")
    DO UPDATE SET
      "attempts" = CASE
        WHEN "LoginRateLimit"."windowStartedAt"
          <= NOW() - INTERVAL '15 minutes'
        THEN 1
        ELSE "LoginRateLimit"."attempts" + 1
      END,
      "windowStartedAt" = CASE
        WHEN "LoginRateLimit"."windowStartedAt"
          <= NOW() - INTERVAL '15 minutes'
        THEN NOW()
        ELSE "LoginRateLimit"."windowStartedAt"
      END,
      "blockedUntil" = CASE
        WHEN "LoginRateLimit"."blockedUntil" > NOW()
        THEN "LoginRateLimit"."blockedUntil"
        WHEN "LoginRateLimit"."windowStartedAt"
          <= NOW() - INTERVAL '15 minutes'
        THEN NULL
        WHEN "LoginRateLimit"."attempts" + 1 >= 10
        THEN NOW() + INTERVAL '15 minutes'
        ELSE NULL
      END,
      "updatedAt" = NOW()
  `;

  const record = await prisma.loginRateLimit.findUnique({
    where: { keyHash },
    select: {
      attempts: true,
      blockedUntil: true,
    },
  });

  return Boolean(
    record &&
    record.attempts <= 10 &&
    (!record.blockedUntil || record.blockedUntil <= new Date())
  );
}

export function getRequestIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");

  if (forwarded) {
    return forwarded.split(",")[0].trim().slice(0, 100);
  }

  return request.headers.get("x-real-ip")?.slice(0, 100) ?? "unknown";
}

export function hasSameOrigin(request: Request): boolean {
  const requestOrigin = request.headers.get("origin");
  const configuredOrigin = process.env.APP_ORIGIN;
  const allowed = isAllowedRequestOrigin(requestOrigin, configuredOrigin);

  if (!allowed) {
    const normalize = (value: string | null | undefined) => {
      if (!value) return null;
      try {
        return new URL(value).origin;
      } catch {
        return "[invalid-origin]";
      }
    };

    console.error("[AUTH_ORIGIN_DIAGNOSTIC_C946199]", {
      requestOrigin: normalize(requestOrigin),
      configuredOrigin: normalize(configuredOrigin),
      hasAppOrigin: Boolean(configuredOrigin),
      renderCommit: process.env.RENDER_GIT_COMMIT ?? null,
      renderService: process.env.RENDER_SERVICE_NAME ?? null,
      renderInstance: process.env.RENDER_INSTANCE_ID ?? null,
    });
  }

  return allowed;
}
