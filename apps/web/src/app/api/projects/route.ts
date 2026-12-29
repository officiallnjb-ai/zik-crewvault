import { NextResponse } from "next/server";
import { randomBytes } from "node:crypto";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { authorizeOrganizationAction } from "@/lib/authorization";
import { hasSameOrigin } from "@/lib/auth";

const CreateSchema = z.object({
  organizationId: z.string().min(1).max(128),
  name: z.string().trim().min(2).max(100),
  description: z.string().trim().max(2000).optional(),
  startDate: z.string().datetime().optional().nullable(),
  endDate: z.string().datetime().optional().nullable(),
}).strict();

const UpdateSchema = z.object({
  organizationId: z.string().min(1).max(128),
  projectId: z.string().min(1).max(128),
  action: z.enum(["update", "approve", "status"]).default("update"),
  name: z.string().trim().min(2).max(100).optional(),
  description: z.string().trim().max(2000).nullable().optional(),
  startDate: z.string().datetime().nullable().optional(),
  endDate: z.string().datetime().nullable().optional(),
  status: z.enum(["ON_HOLD", "COMPLETED", "CANCELLED"]).optional(),
}).strict();

function denied(reason: string) {
  return NextResponse.json(
    { error: "Access denied." },
    { status: reason === "UNAUTHENTICATED_OR_NO_ACTIVE_MEMBERSHIP" ? 401 : 403 }
  );
}

export async function GET(request: Request) {
  const organizationId = new URL(request.url).searchParams.get("organizationId") ?? "";
  const result = await authorizeOrganizationAction(organizationId, "projects:read");
  if (!result.allowed) return denied(result.reason);

  if (result.access.role === "EMPLOYEE") {
    const projects = await prisma.project.findMany({
      where: {
        organizationId,
        tasks: { some: { assignedToId: result.access.membershipId } },
      },
      select: {
        id: true,
        name: true,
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

  const projects = await prisma.project.findMany({
    where: { organizationId },
    include: {
      _count: { select: { tasks: true, budgets: true } },
      budgets: {
        select: { id: true, name: true, amount: true, currency: true, status: true },
      },
    },
    orderBy: { createdAt: "desc" },
  });

  return NextResponse.json({
    projects: projects.map((project) => ({
      ...project,
      budgets: project.budgets.map((budget) => ({
        ...budget,
        amount: budget.amount.toString(),
      })),
    })),
  });
}

export async function POST(request: Request) {
  if (!hasSameOrigin(request)) {
    return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  }

  if (Number(request.headers.get("content-length") ?? 0) > 16_384) {
    return NextResponse.json({ error: "Request too large." }, { status: 413 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON." }, { status: 400 });
  }

  const parsed = CreateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid project details.", details: parsed.error.flatten() }, { status: 400 });
  }

  const data = parsed.data;
  const result = await authorizeOrganizationAction(data.organizationId, "projects:create");
  if (!result.allowed) return denied(result.reason);

  const startDate = data.startDate ? new Date(data.startDate) : null;
  const endDate = data.endDate ? new Date(data.endDate) : null;

  if (startDate && endDate && startDate > endDate) {
    return NextResponse.json({ error: "Project end date must not precede its start date." }, { status: 400 });
  }

  const baseSlug = data.name.toLowerCase()
    .normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 70) || "project";

  const project = await prisma.$transaction(async (tx) => {
    const created = await tx.project.create({
      data: {
        organizationId: data.organizationId,
        name: data.name,
        slug: `${baseSlug}-${randomBytes(5).toString("hex")}`,
        description: data.description || null,
        startDate,
        endDate,
      },
    });

    await tx.auditEvent.create({
      data: {
        organizationId: data.organizationId,
        actorId: result.access.membershipId,
        action: "PROJECT_CREATED",
        entityType: "Project",
        entityId: created.id,
        after: { name: created.name, status: created.status },
      },
    });

    return created;
  });

  return NextResponse.json({ project }, { status: 201 });
}

export async function PATCH(request: Request) {
  if (!hasSameOrigin(request)) {
    return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON." }, { status: 400 });
  }

  const parsed = UpdateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid project update.", details: parsed.error.flatten() }, { status: 400 });
  }

  const data = parsed.data;
  const permission = data.action === "approve" ? "projects:approve" : "projects:update";
  const result = await authorizeOrganizationAction(data.organizationId, permission);
  if (!result.allowed) return denied(result.reason);

  const existing = await prisma.project.findFirst({
    where: { id: data.projectId, organizationId: data.organizationId },
  });

  if (!existing) {
    return NextResponse.json({ error: "Project not found." }, { status: 404 });
  }

  if (data.action === "approve") {
    if (existing.status !== "PLANNING") {
      return NextResponse.json({ error: "Only planning projects can be approved." }, { status: 409 });
    }
  } else if (data.action === "status" && !data.status) {
    return NextResponse.json({ error: "A valid project status is required." }, { status: 400 });
  } else if (data.action === "update" && !data.name && data.description === undefined &&
    data.startDate === undefined && data.endDate === undefined) {
    return NextResponse.json({ error: "No project changes supplied." }, { status: 400 });
  }

  const startDate = data.startDate === undefined ? existing.startDate :
    data.startDate === null ? null : new Date(data.startDate);
  const endDate = data.endDate === undefined ? existing.endDate :
    data.endDate === null ? null : new Date(data.endDate);

  if (startDate && endDate && startDate > endDate) {
    return NextResponse.json({ error: "Project end date must not precede its start date." }, { status: 400 });
  }

  const updated = await prisma.$transaction(async (tx) => {
    const project = await tx.project.update({
      where: { id: existing.id },
      data: data.action === "approve"
        ? { status: "ACTIVE" }
        : data.action === "status"
          ? { status: data.status }
          : {
              ...(data.name ? { name: data.name } : {}),
              ...(data.description !== undefined ? { description: data.description } : {}),
              ...(data.startDate !== undefined ? { startDate } : {}),
              ...(data.endDate !== undefined ? { endDate } : {}),
            },
    });

    await tx.auditEvent.create({
      data: {
        organizationId: data.organizationId,
        actorId: result.access.membershipId,
        action: data.action === "approve" ? "PROJECT_APPROVED" :
          data.action === "status" ? "PROJECT_STATUS_CHANGED" : "PROJECT_UPDATED",
        entityType: "Project",
        entityId: project.id,
        before: { name: existing.name, status: existing.status },
        after: { name: project.name, status: project.status },
      },
    });

    return project;
  });

  return NextResponse.json({ project: updated });
}
