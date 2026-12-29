import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { authorizeOrganizationAction, authorizeTaskAccess } from "@/lib/authorization";
import { getActiveOrganizationMembership } from "@/lib/authorization";
import { hasSameOrigin } from "@/lib/auth";
import { canReviewTask } from "@/lib/operations-validation";

const CreateSchema = z.object({
  organizationId: z.string().min(1).max(128),
  projectId: z.string().min(1).max(128),
  budgetId: z.string().min(1).max(128).nullable().optional(),
  assignedToId: z.string().min(1).max(128).nullable().optional(),
  title: z.string().trim().min(2).max(160),
  description: z.string().trim().max(3000).optional(),
  budgetAmount: z.number().positive().max(9999999999999999).nullable().optional(),
  currency: z.string().trim().length(3).transform((v) => v.toUpperCase()).default("USD"),
  dueAt: z.string().datetime().nullable().optional(),
}).strict();

const UpdateSchema = z.object({
  organizationId: z.string().min(1).max(128),
  taskId: z.string().min(1).max(128),
  action: z.enum(["update", "employee_update", "review"]),
  title: z.string().trim().min(2).max(160).optional(),
  description: z.string().trim().max(3000).nullable().optional(),
  assignedToId: z.string().min(1).max(128).nullable().optional(),
  budgetId: z.string().min(1).max(128).nullable().optional(),
  budgetAmount: z.number().positive().max(9999999999999999).nullable().optional(),
  currency: z.string().trim().length(3).transform((v) => v.toUpperCase()).optional(),
  dueAt: z.string().datetime().nullable().optional(),
  status: z.enum(["IN_PROGRESS", "SUBMITTED", "COMPLETED", "BLOCKED", "TODO"]).optional(),
}).strict();

function denied(reason: string) {
  return NextResponse.json({ error: "Access denied." }, {
    status: reason === "UNAUTHENTICATED_OR_NO_ACTIVE_MEMBERSHIP" ? 401 : 403,
  });
}

export async function GET(request: Request) {
  const organizationId = new URL(request.url).searchParams.get("organizationId") ?? "";
  const access = await getActiveOrganizationMembership(organizationId);
  if (!access) return denied("UNAUTHENTICATED_OR_NO_ACTIVE_MEMBERSHIP");

  const employee = access.role === "EMPLOYEE";
  const permission = employee ? "tasks:read_assigned" : "tasks:read_all";
  const result = await authorizeOrganizationAction(organizationId, permission);
  if (!result.allowed) return denied(result.reason ?? "TASK_ACCESS_DENIED");

  const tasks = await prisma.task.findMany({
    where: {
      organizationId,
      ...(employee ? { assignedToId: access.membershipId } : {}),
    },
    include: {
      project: { select: { id: true, name: true, status: true } },
      budget: { select: { id: true, name: true, amount: true, currency: true, status: true } },
      assignee: { select: { id: true, role: true, status: true, user: { select: { name: true, email: true } } } },
      allocations: {
        where: employee
          ? { organizationId, status: "APPROVED", recipientId: access.membershipId }
          : {},
        select: {
          id: true,
          amount: true,
          currency: true,
          purpose: true,
          approvedAt: true,
          ...(employee ? {} : { recipientId: true }),
        },
        orderBy: { approvedAt: "desc" },
      },
    },
    orderBy: [{ dueAt: "asc" }, { createdAt: "desc" }],
  });

  return NextResponse.json({
    tasks: tasks.map((task) => ({
      ...task,
      budgetAmount: task.budgetAmount?.toString() ?? null,
      // Employees receive only task-level funding explicitly approved for them.
      budget: employee || !task.budget
        ? null
        : { ...task.budget, amount: task.budget.amount.toString() },
      allocations: employee
        ? task.allocations.map((allocation) => ({
            id: allocation.id,
            amount: allocation.amount.toString(),
            currency: allocation.currency,
            purpose: allocation.purpose,
            approvedAt: allocation.approvedAt,
          }))
        : undefined,
    })),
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
    return NextResponse.json({ error: "Invalid task details.", details: parsed.error.flatten() }, { status: 400 });
  }

  const data = parsed.data;
  const result = await authorizeOrganizationAction(data.organizationId, "tasks:create");
  if (!result.allowed) return denied(result.reason ?? "TASK_ACCESS_DENIED");

  const project = await prisma.project.findFirst({
    where: { id: data.projectId, organizationId: data.organizationId },
    select: { id: true, status: true },
  });
  if (!project) return NextResponse.json({ error: "Project not found in this organisation." }, { status: 404 });
  if (project.status === "COMPLETED" || project.status === "CANCELLED") {
    return NextResponse.json({ error: "Tasks cannot be added to completed or cancelled projects." }, { status: 409 });
  }

  if (data.assignedToId) {
    const member = await prisma.membership.findFirst({
      where: {
        id: data.assignedToId,
        organizationId: data.organizationId,
        status: "ACTIVE",
        role: "EMPLOYEE",
      },
      select: { id: true },
    });
    if (!member) return NextResponse.json({ error: "Assignee must be an active employee in this organisation." }, { status: 400 });
  }

  let budget: { id: string; currency: string } | null = null;
  if (data.budgetId) {
    budget = await prisma.budget.findFirst({
      where: {
        id: data.budgetId,
        organizationId: data.organizationId,
        status: "ACTIVE",
        OR: [{ projectId: null }, { projectId: data.projectId }],
      },
      select: { id: true, currency: true },
    });
    if (!budget) return NextResponse.json({ error: "Budget must be active and belong to this organisation and project." }, { status: 400 });
    if (budget.currency !== data.currency) {
      return NextResponse.json({ error: "Task currency must match its budget currency." }, { status: 400 });
    }
  }

  const task = await prisma.$transaction(async (tx) => {
    const created = await tx.task.create({
      data: {
        organizationId: data.organizationId,
        projectId: data.projectId,
        budgetId: data.budgetId ?? null,
        assignedToId: data.assignedToId ?? null,
        createdById: result.access.membershipId,
        title: data.title,
        description: data.description || null,
        budgetAmount: data.budgetAmount ?? null,
        currency: data.currency,
        dueAt: data.dueAt ? new Date(data.dueAt) : null,
      },
    });

    await tx.auditEvent.create({
      data: {
        organizationId: data.organizationId,
        actorId: result.access.membershipId,
        action: "TASK_CREATED",
        entityType: "Task",
        entityId: created.id,
        after: { title: created.title, projectId: created.projectId, assignedToId: created.assignedToId },
      },
    });

    return created;
  });

  return NextResponse.json({ task: { ...task, budgetAmount: task.budgetAmount?.toString() ?? null } }, { status: 201 });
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
    return NextResponse.json({ error: "Invalid task update.", details: parsed.error.flatten() }, { status: 400 });
  }

  const data = parsed.data;

  if (data.action === "employee_update") {
    const result = await authorizeTaskAccess(data.organizationId, data.taskId, "update_assigned");
    if (!result.allowed) return denied(result.reason ?? "TASK_ACCESS_DENIED");

    if (data.status !== "IN_PROGRESS" && data.status !== "SUBMITTED") {
      return NextResponse.json({ error: "Employees may only start or submit their assigned tasks." }, { status: 403 });
    }

    const existing = await prisma.task.findFirst({
      where: { id: data.taskId, organizationId: data.organizationId },
    });
    if (!existing) return NextResponse.json({ error: "Task not found." }, { status: 404 });

    if (existing.status === "COMPLETED" || existing.status === "CANCELLED") {
      return NextResponse.json({ error: "This task is no longer editable." }, { status: 409 });
    }

    const updated = await prisma.$transaction(async (tx) => {
      const task = await tx.task.update({
        where: { id: existing.id },
        data: {
          status: data.status,
          ...(data.status === "SUBMITTED" ? { submittedAt: new Date() } : {}),
        },
      });

      await tx.auditEvent.create({
        data: {
          organizationId: data.organizationId,
          actorId: result.access.membershipId,
          action: data.status === "SUBMITTED" ? "TASK_SUBMITTED" : "TASK_STARTED",
          entityType: "Task",
          entityId: task.id,
          before: { status: existing.status },
          after: { status: task.status },
        },
      });

      return task;
    });

    return NextResponse.json({ task: updated });
  }

  if (data.action === "review") {
    const result = await authorizeTaskAccess(data.organizationId, data.taskId, "review");
    if (!result.allowed) return denied(result.reason ?? "TASK_ACCESS_DENIED");

    if (data.status !== "COMPLETED" && data.status !== "BLOCKED" && data.status !== "TODO") {
      return NextResponse.json({ error: "Review must set the task to completed, blocked or returned to TODO." }, { status: 400 });
    }

    const existing = await prisma.task.findFirst({
      where: { id: data.taskId, organizationId: data.organizationId },
    });
    if (!existing) return NextResponse.json({ error: "Task not found." }, { status: 404 });
    if (!canReviewTask(existing.status, data.status)) {
      return NextResponse.json(
        { error: "Only submitted tasks can be reviewed. Blocked tasks must be corrected and resubmitted by their assigned employee." },
        { status: 409 }
      );
    }

    const updated = await prisma.$transaction(async (tx) => {
      const task = await tx.task.update({
        where: { id: existing.id },
        data: {
          status: data.status,
          completedAt: data.status === "COMPLETED" ? new Date() : null,
        },
      });

      await tx.auditEvent.create({
        data: {
          organizationId: data.organizationId,
          actorId: result.access.membershipId,
          action: "TASK_REVIEWED",
          entityType: "Task",
          entityId: task.id,
          before: { status: existing.status },
          after: { status: task.status },
        },
      });

      return task;
    });

    return NextResponse.json({ task: updated });
  }

  const result = await authorizeOrganizationAction(data.organizationId, "tasks:assign");
  if (!result.allowed) return denied(result.reason ?? "TASK_ACCESS_DENIED");

  const existing = await prisma.task.findFirst({
    where: { id: data.taskId, organizationId: data.organizationId },
  });
  if (!existing) return NextResponse.json({ error: "Task not found." }, { status: 404 });

  if (data.assignedToId !== undefined && data.assignedToId !== null) {
    const member = await prisma.membership.findFirst({
      where: { id: data.assignedToId, organizationId: data.organizationId, status: "ACTIVE", role: "EMPLOYEE" },
      select: { id: true },
    });
    if (!member) return NextResponse.json({ error: "Assignee must be an active employee in this organisation." }, { status: 400 });
  }

  if (data.budgetId) {
    const budget = await prisma.budget.findFirst({
      where: {
        id: data.budgetId,
        organizationId: data.organizationId,
        status: "ACTIVE",
        OR: [{ projectId: null }, { projectId: existing.projectId }],
      },
      select: { currency: true },
    });
    if (!budget) return NextResponse.json({ error: "Selected budget is not active or does not belong to this project." }, { status: 400 });
    if ((data.currency ?? existing.currency) !== budget.currency) {
      return NextResponse.json({ error: "Task currency must match its budget currency." }, { status: 400 });
    }
  }

  const updated = await prisma.$transaction(async (tx) => {
    const task = await tx.task.update({
      where: { id: existing.id },
      data: {
        ...(data.title ? { title: data.title } : {}),
        ...(data.description !== undefined ? { description: data.description } : {}),
        ...(data.assignedToId !== undefined ? { assignedToId: data.assignedToId } : {}),
        ...(data.budgetId !== undefined ? { budgetId: data.budgetId } : {}),
        ...(data.budgetAmount !== undefined ? { budgetAmount: data.budgetAmount } : {}),
        ...(data.currency ? { currency: data.currency } : {}),
        ...(data.dueAt !== undefined ? { dueAt: data.dueAt ? new Date(data.dueAt) : null } : {}),
      },
    });

    await tx.auditEvent.create({
      data: {
        organizationId: data.organizationId,
        actorId: result.access.membershipId,
        action: "TASK_UPDATED",
        entityType: "Task",
        entityId: task.id,
        before: { title: existing.title, assignedToId: existing.assignedToId, status: existing.status },
        after: { title: task.title, assignedToId: task.assignedToId, status: task.status },
      },
    });

    return task;
  });

  return NextResponse.json({ task: { ...updated, budgetAmount: updated.budgetAmount?.toString() ?? null } });
}
