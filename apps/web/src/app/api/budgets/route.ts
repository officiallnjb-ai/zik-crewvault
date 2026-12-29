import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { authorizeOrganizationAction } from "@/lib/authorization";
import { hasSameOrigin } from "@/lib/auth";
import { canCloseBudget, isValidDateRange } from "@/lib/operations-validation";

const CreateSchema = z.object({
  organizationId: z.string().min(1).max(128),
  projectId: z.string().min(1).max(128).nullable().optional(),
  name: z.string().trim().min(2).max(100),
  amount: z.number().positive().max(9999999999999999),
  currency: z.string().trim().length(3).transform((v) => v.toUpperCase()),
  startsAt: z.string().datetime().nullable().optional(),
  endsAt: z.string().datetime().nullable().optional(),
}).strict();

const UpdateSchema = z.object({
  organizationId: z.string().min(1).max(128),
  budgetId: z.string().min(1).max(128),
  action: z.enum(["update", "approve", "close"]),
  name: z.string().trim().min(2).max(100).optional(),
  amount: z.number().positive().max(9999999999999999).optional(),
  startsAt: z.string().datetime().nullable().optional(),
  endsAt: z.string().datetime().nullable().optional(),
}).strict();

function denied(reason: string) {
  return NextResponse.json({ error: "Access denied." }, {
    status: reason === "UNAUTHENTICATED_OR_NO_ACTIVE_MEMBERSHIP" ? 401 : 403,
  });
}

export async function GET(request: Request) {
  const organizationId = new URL(request.url).searchParams.get("organizationId") ?? "";
  const result = await authorizeOrganizationAction(organizationId, "budgets:read");
  if (!result.allowed) return denied(result.reason);

  const budgets = await prisma.budget.findMany({
    where: { organizationId },
    include: {
      project: { select: { id: true, name: true } },
      _count: { select: { tasks: true, allocations: true } },
    },
    orderBy: { createdAt: "desc" },
  });

  return NextResponse.json({
    budgets: budgets.map((budget) => ({ ...budget, amount: budget.amount.toString() })),
  });
}

export async function POST(request: Request) {
  if (!hasSameOrigin(request)) {
    return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  }

  let body: unknown;
  try { body = await request.json(); }
  catch { return NextResponse.json({ error: "Invalid JSON." }, { status: 400 }); }

  const parsed = CreateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid budget details.", details: parsed.error.flatten() }, { status: 400 });
  }

  const data = parsed.data;
  const result = await authorizeOrganizationAction(data.organizationId, "budgets:create");
  if (!result.allowed) return denied(result.reason);

  const startsAt = data.startsAt ? new Date(data.startsAt) : null;
  const endsAt = data.endsAt ? new Date(data.endsAt) : null;

  if (!isValidDateRange(startsAt, endsAt)) {
    return NextResponse.json({ error: "Budget end date must not precede its start date." }, { status: 400 });
  }

  if (data.projectId) {
    const project = await prisma.project.findFirst({
      where: { id: data.projectId, organizationId: data.organizationId },
      select: { id: true },
    });
    if (!project) return NextResponse.json({ error: "Project not found in this organisation." }, { status: 404 });
  }

  const budget = await prisma.$transaction(async (tx) => {
    const created = await tx.budget.create({
      data: {
        organizationId: data.organizationId,
        projectId: data.projectId ?? null,
        name: data.name,
        amount: data.amount,
        currency: data.currency,
        startsAt,
        endsAt,
      },
    });

    await tx.auditEvent.create({
      data: {
        organizationId: data.organizationId,
        actorId: result.access.membershipId,
        action: "BUDGET_CREATED",
        entityType: "Budget",
        entityId: created.id,
        after: { name: created.name, amount: data.amount, currency: created.currency },
      },
    });

    return created;
  });

  return NextResponse.json({ budget: { ...budget, amount: budget.amount.toString() } }, { status: 201 });
}

export async function PATCH(request: Request) {
  if (!hasSameOrigin(request)) {
    return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  }

  let body: unknown;
  try { body = await request.json(); }
  catch { return NextResponse.json({ error: "Invalid JSON." }, { status: 400 }); }

  const parsed = UpdateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid budget update.", details: parsed.error.flatten() }, { status: 400 });
  }

  const data = parsed.data;
  const permission = data.action === "update" ? "budgets:create" : "budgets:approve";
  const result = await authorizeOrganizationAction(data.organizationId, permission);
  if (!result.allowed) return denied(result.reason);

  const existing = await prisma.budget.findFirst({
    where: { id: data.budgetId, organizationId: data.organizationId },
  });
  if (!existing) return NextResponse.json({ error: "Budget not found." }, { status: 404 });

  if (data.action === "approve" && existing.status !== "DRAFT") {
    return NextResponse.json({ error: "Only draft budgets can be approved." }, { status: 409 });
  }
  if (data.action === "close" && existing.status !== "ACTIVE") {
    return NextResponse.json({ error: "Only active budgets can be closed." }, { status: 409 });
  }

  if (data.action === "close") {
    const pendingAllocations = await prisma.fundAllocation.count({
      where: {
        organizationId: data.organizationId,
        budgetId: existing.id,
        status: "PENDING",
      },
    });

    if (!canCloseBudget(pendingAllocations)) {
      return NextResponse.json(
        {
          error: "This budget cannot be closed while allocation requests are pending.",
          pendingAllocations,
        },
        { status: 409 },
      );
    }
  }
  if (data.action === "update" && existing.status !== "DRAFT") {
    return NextResponse.json({ error: "Only draft budgets can be edited." }, { status: 409 });
  }

  if (
    data.action === "update" &&
    data.name === undefined &&
    data.amount === undefined &&
    data.startsAt === undefined &&
    data.endsAt === undefined
  ) {
    return NextResponse.json({ error: "No budget changes supplied." }, { status: 400 });
  }

  const startsAt = data.startsAt === undefined
    ? existing.startsAt
    : data.startsAt === null ? null : new Date(data.startsAt);

  const endsAt = data.endsAt === undefined
    ? existing.endsAt
    : data.endsAt === null ? null : new Date(data.endsAt);

  if (!isValidDateRange(startsAt, endsAt)) {
    return NextResponse.json(
      { error: "Budget end date cannot be earlier than its start date." },
      { status: 400 }
    );
  }

  const updated = await prisma.$transaction(async (tx) => {
    const budget = await tx.budget.update({
      where: { id: existing.id },
      data: data.action === "approve" ? { status: "ACTIVE" } :
        data.action === "close" ? { status: "CLOSED" } : {
          ...(data.name ? { name: data.name } : {}),
          ...(data.amount !== undefined ? { amount: data.amount } : {}),
          ...(data.startsAt !== undefined ? { startsAt } : {}),
          ...(data.endsAt !== undefined ? { endsAt } : {}),
        },
    });

    await tx.auditEvent.create({
      data: {
        organizationId: data.organizationId,
        actorId: result.access.membershipId,
        action: data.action === "approve" ? "BUDGET_APPROVED" :
          data.action === "close" ? "BUDGET_CLOSED" : "BUDGET_UPDATED",
        entityType: "Budget",
        entityId: budget.id,
        before: { name: existing.name, amount: existing.amount.toString(), status: existing.status },
        after: { name: budget.name, amount: budget.amount.toString(), status: budget.status },
      },
    });

    return budget;
  });

  return NextResponse.json({ budget: { ...updated, amount: updated.amount.toString() } });
}
