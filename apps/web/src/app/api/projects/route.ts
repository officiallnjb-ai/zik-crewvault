import { NextResponse } from "next/server";
import { randomBytes } from "node:crypto";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import {
  authorizeOrganizationAction,
} from "@/lib/authorization";
import { hasSameOrigin } from "@/lib/auth";

const ProjectInput = z.object({
  organizationId: z.string().min(1).max(128),
  name: z.string().trim().min(2).max(100),
  description: z.string().trim().max(2000).optional(),
}).strict();

export async function GET(request: Request) {
  const url = new URL(request.url);
  const organizationId = url.searchParams.get("organizationId") ?? "";

  const result = await authorizeOrganizationAction(
    organizationId,
    "projects:read"
  );

  if (!result.allowed) {
    return NextResponse.json(
      { error: "Access denied." },
      { status: result.reason === "UNAUTHENTICATED_OR_NO_ACTIVE_MEMBERSHIP" ? 401 : 403 }
    );
  }

  const projects = await prisma.project.findMany({
    where: {
      organizationId,
      ...(result.access.role === "EMPLOYEE"
        ? {
            tasks: {
              some: {
                assignedToId: result.access.membershipId,
              },
            },
          }
        : {}),
    },
    select: {
      id: true,
      name: true,
      slug: true,
      description: true,
      status: true,
      startDate: true,
      endDate: true,
      createdAt: true,
      updatedAt: true,
    },
    orderBy: { createdAt: "desc" },
  });

  return NextResponse.json({ projects });
}

export async function POST(request: Request) {
  if (!hasSameOrigin(request)) {
    return NextResponse.json(
      { error: "Invalid request origin." },
      { status: 403 }
    );
  }

  const contentLength = Number(request.headers.get("content-length") ?? 0);
  if (contentLength > 16_384) {
    return NextResponse.json(
      { error: "Request too large." },
      { status: 413 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON." },
      { status: 400 }
    );
  }

  const parsed = ProjectInput.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid project details.", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const { organizationId, name, description } = parsed.data;

  const result = await authorizeOrganizationAction(
    organizationId,
    "projects:create"
  );

  if (!result.allowed) {
    return NextResponse.json(
      { error: "Access denied." },
      { status: result.reason === "UNAUTHENTICATED_OR_NO_ACTIVE_MEMBERSHIP" ? 401 : 403 }
    );
  }

  const baseSlug = name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 70) || "project";

  const slug = `${baseSlug}-${randomBytes(4).toString("hex")}`;

  const project = await prisma.$transaction(async (tx) => {
    const created = await tx.project.create({
      data: {
        organizationId,
        name,
        slug,
        description: description || null,
        status: "PLANNING",
      },
      select: {
        id: true,
        name: true,
        slug: true,
        description: true,
        status: true,
        createdAt: true,
      },
    });

    await tx.auditEvent.create({
      data: {
        organizationId,
        actorId: result.access.membershipId,
        action: "PROJECT_CREATED",
        entityType: "Project",
        entityId: created.id,
        after: {
          name: created.name,
          slug: created.slug,
          status: created.status,
        },
      },
    });

    return created;
  });

  return NextResponse.json({ project }, { status: 201 });
}
