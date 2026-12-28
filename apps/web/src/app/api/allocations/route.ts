import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { authorizeOrganizationAction } from "@/lib/authorization";
import { hasSameOrigin } from "@/lib/auth";
import {
  availableBudgetMinor,
  isBalancedJournal,
  toMinorUnits,
} from "@/lib/financial-validation";

const CreateSchema = z.object({
  organizationId: z.string().min(1).max(128),
  budgetId: z.string().min(1).max(128),
  projectId: z.string().min(1).max(128).nullable().optional(),
  taskId: z.string().min(1).max(128).nullable().optional(),
  recipientId: z.string().min(1).max(128).nullable().optional(),
  amount: z.number().positive().max(9999999999999999),
  currency: z.string().trim().length(3).transform((v) => v.toUpperCase()),
  purpose: z.string().trim().min(3).max(500),
}).strict();

const DecisionSchema = z.object({
  organizationId: z.string().min(1).max(128),
  allocationId: z.string().min(1).max(128),
  action: z.enum(["approve", "reject"]),
  decisionNote: z.string().trim().max(1000).nullable().optional(),
}).strict();

function denied(reason: string) {
  return NextResponse.json(
    { error: "Access denied." },
    {
      status:
        reason === "UNAUTHENTICATED_OR_NO_ACTIVE_MEMBERSHIP" ? 401 : 403,
    },
  );
}

function idempotencyHash(
  organizationId: string,
  allocationId: string,
  key: string,
) {
  return createHash("sha256")
    .update(`${organizationId}:allocation:${allocationId}:${key}`)
    .digest("hex");
}

function serializeAllocation<T extends {
  amount: { toString(): string };
}>(allocation: T) {
  return {
    ...allocation,
    amount: allocation.amount.toString(),
  };
}

export async function GET(request: Request) {
  const organizationId =
    new URL(request.url).searchParams.get("organizationId") ?? "";

  const result = await authorizeOrganizationAction(
    organizationId,
    "budgets:read",
  );

  if (!result.allowed) return denied(result.reason);

  const allocations = await prisma.fundAllocation.findMany({
    where: { organizationId },
    include: {
      budget: { select: { id: true, name: true, currency: true } },
      project: { select: { id: true, name: true } },
      task: { select: { id: true, title: true, status: true } },
      recipient: {
        select: {
          id: true,
          role: true,
          user: { select: { name: true, email: true } },
        },
      },
      creator: {
        select: {
          id: true,
          user: { select: { name: true, email: true } },
        },
      },
      approver: {
        select: {
          id: true,
          user: { select: { name: true, email: true } },
        },
      },
    },
    orderBy: { createdAt: "desc" },
  });

  return NextResponse.json({
    allocations: allocations.map(serializeAllocation),
  });
}

export async function POST(request: Request) {
  if (!hasSameOrigin(request)) {
    return NextResponse.json(
      { error: "Invalid request origin." },
      { status: 403 },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON." }, { status: 400 });
  }

  const parsed = CreateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid allocation details.", details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const data = parsed.data;

  // Operational managers/admins can request allocations.
  // Finance can also create requests through its finance permission.
  let result = await authorizeOrganizationAction(
    data.organizationId,
    "budgets:create",
  );

  if (!result.allowed) {
    result = await authorizeOrganizationAction(
      data.organizationId,
      "finance:manage",
    );
  }

  if (!result.allowed) return denied(result.reason);

  const amountMinor = toMinorUnits(data.amount);
  if (amountMinor === null || amountMinor <= 0) {
    return NextResponse.json(
      { error: "Allocation amount must have no more than two decimal places." },
      { status: 400 },
    );
  }

  const budget = await prisma.budget.findFirst({
    where: {
      id: data.budgetId,
      organizationId: data.organizationId,
    },
    select: {
      id: true,
      projectId: true,
      amount: true,
      currency: true,
      status: true,
    },
  });

  if (!budget) {
    return NextResponse.json({ error: "Budget not found." }, { status: 404 });
  }

  if (budget.status !== "ACTIVE") {
    return NextResponse.json(
      { error: "Allocations require an active budget." },
      { status: 409 },
    );
  }

  if (budget.currency.toUpperCase() !== data.currency) {
    return NextResponse.json(
      { error: "Allocation currency must match the budget currency." },
      { status: 400 },
    );
  }

  const projectId = data.projectId ?? budget.projectId;

  if (budget.projectId && projectId !== budget.projectId) {
    return NextResponse.json(
      { error: "Allocation project must match the budget project." },
      { status: 400 },
    );
  }

  if (projectId) {
    const project = await prisma.project.findFirst({
      where: {
        id: projectId,
        organizationId: data.organizationId,
      },
      select: { id: true },
    });

    if (!project) {
      return NextResponse.json(
        { error: "Project not found in this organisation." },
        { status: 404 },
      );
    }
  }

  if (data.taskId) {
    const task = await prisma.task.findFirst({
      where: {
        id: data.taskId,
        organizationId: data.organizationId,
      },
      select: {
        id: true,
        projectId: true,
        budgetId: true,
      },
    });

    if (!task) {
      return NextResponse.json({ error: "Task not found." }, { status: 404 });
    }

    if (
      !projectId ||
      task.projectId !== projectId ||
      (task.budgetId !== null && task.budgetId !== budget.id)
    ) {
      return NextResponse.json(
        { error: "Task, project and budget relationships do not match." },
        { status: 400 },
      );
    }
  }

  if (data.recipientId) {
    const recipient = await prisma.membership.findFirst({
      where: {
        id: data.recipientId,
        organizationId: data.organizationId,
        status: "ACTIVE",
      },
      select: { id: true },
    });

    if (!recipient) {
      return NextResponse.json(
        { error: "Recipient must be an active organisation member." },
        { status: 400 },
      );
    }
  }

  const requestKey = request.headers.get("Idempotency-Key")?.trim() ?? "";
  if (requestKey.length < 8 || requestKey.length > 128) {
    return NextResponse.json(
      { error: "A valid Idempotency-Key header is required (8–128 characters)." },
      { status: 400 },
    );
  }

  const requestHash = createHash("sha256")
    .update(`${data.organizationId}:allocation-request:${requestKey}`)
    .digest("hex");

  const matchesRequest = (existing: { organizationId: string; budgetId: string; projectId: string | null; taskId: string | null; recipientId: string | null; amount: { toString(): string }; currency: string; purpose: string }) =>
    existing.organizationId === data.organizationId &&
    existing.budgetId === budget.id &&
    existing.projectId === projectId &&
    existing.taskId === (data.taskId ?? null) &&
    existing.recipientId === (data.recipientId ?? null) &&
    toMinorUnits(existing.amount.toString()) === amountMinor &&
    existing.currency === data.currency &&
    existing.purpose === data.purpose;

  const previous = await prisma.fundAllocation.findUnique({
    where: { idempotencyKey: requestHash },
  });

  if (previous) {
    if (!matchesRequest(previous)) {
      return NextResponse.json(
        { error: "This Idempotency-Key was already used for a different request." },
        { status: 409 },
      );
    }
    return NextResponse.json(
      { allocation: serializeAllocation(previous), idempotentReplay: true },
      { status: 200 },
    );
  }

  try {
  const allocation = await prisma.$transaction(async (tx) => {
    const created = await tx.fundAllocation.create({
      data: {
        organizationId: data.organizationId,
        budgetId: budget.id,
        projectId,
        taskId: data.taskId ?? null,
        recipientId: data.recipientId ?? null,
        createdById: result.access.membershipId,
        amount: data.amount,
        currency: data.currency,
        purpose: data.purpose,
        status: "PENDING",
        idempotencyKey: requestHash,
      },
    });

    await tx.auditEvent.create({
      data: {
        organizationId: data.organizationId,
        actorId: result.access.membershipId,
        action: "FUND_ALLOCATION_REQUESTED",
        entityType: "FundAllocation",
        entityId: created.id,
        after: {
          amount: created.amount.toString(),
          currency: created.currency,
          budgetId: created.budgetId,
          projectId: created.projectId,
          taskId: created.taskId,
          recipientId: created.recipientId,
          purpose: created.purpose,
          status: created.status,
        },
      },
    });

    return created;
  });

  return NextResponse.json(
    { allocation: serializeAllocation(allocation) },
    { status: 201 },
  );
  } catch (error) {
    const isUniqueConflict =
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "P2002";

    if (isUniqueConflict) {
      const existing = await prisma.fundAllocation.findUnique({
        where: { idempotencyKey: requestHash },
      });

      if (existing) {
        if (!matchesRequest(existing)) {
          return NextResponse.json(
            { error: "This Idempotency-Key was already used for a different request." },
            { status: 409 },
          );
        }
        return NextResponse.json(
          { allocation: serializeAllocation(existing), idempotentReplay: true },
          { status: 200 },
        );
      }
    }

    throw error;
  }
}

export async function PATCH(request: Request) {
  if (!hasSameOrigin(request)) {
    return NextResponse.json(
      { error: "Invalid request origin." },
      { status: 403 },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON." }, { status: 400 });
  }

  const parsed = DecisionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid allocation decision.", details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const data = parsed.data;
  const result = await authorizeOrganizationAction(
    data.organizationId,
    "finance:manage",
  );

  if (!result.allowed) return denied(result.reason);

  const requestKey = request.headers.get("Idempotency-Key")?.trim() ?? "";

  if (
    data.action === "approve" &&
    (requestKey.length < 8 || requestKey.length > 128)
  ) {
    return NextResponse.json(
      { error: "Approval requires an Idempotency-Key between 8 and 128 characters." },
      { status: 400 },
    );
  }

  const journalKey =
    data.action === "approve"
      ? idempotencyHash(data.organizationId, data.allocationId, requestKey)
      : null;

  const existing = await prisma.fundAllocation.findFirst({
    where: {
      id: data.allocationId,
      organizationId: data.organizationId,
    },
  });

  if (!existing) {
    return NextResponse.json(
      { error: "Allocation not found." },
      { status: 404 },
    );
  }

  if (existing.status === "APPROVED" && journalKey) {
    const journal = await prisma.financialLedgerJournal.findUnique({
      where: { idempotencyKey: journalKey },
      include: { entries: true },
    });

    if (journal) {
      return NextResponse.json({
        allocation: serializeAllocation(existing),
        journal: {
          id: journal.id,
          entries: journal.entries.map((entry) => ({
            accountCode: entry.accountCode,
            direction: entry.direction,
            amount: entry.amount.toString(),
          })),
        },
        idempotentReplay: true,
      });
    }
  }

  if (existing.status !== "PENDING") {
    return NextResponse.json(
      { error: "Only pending allocations can receive a decision." },
      { status: 409 },
    );
  }

  try {
    const outcome = await prisma.$transaction(
      async (tx) => {
        const allocation = await tx.fundAllocation.findFirst({
          where: {
            id: data.allocationId,
            organizationId: data.organizationId,
          },
          include: {
            budget: {
              select: {
                id: true,
                amount: true,
                currency: true,
                status: true,
              },
            },
          },
        });

        if (!allocation) {
          throw new Error("ALLOCATION_NOT_FOUND");
        }

        if (allocation.status !== "PENDING") {
          throw new Error("ALLOCATION_ALREADY_DECIDED");
        }

        if (data.action === "reject") {
          const rejected = await tx.fundAllocation.update({
            where: { id: allocation.id },
            data: {
              status: "REJECTED",
              approvedById: result.access.membershipId,
              decisionNote: data.decisionNote ?? null,
            },
          });

          await tx.auditEvent.create({
            data: {
              organizationId: data.organizationId,
              actorId: result.access.membershipId,
              action: "FUND_ALLOCATION_REJECTED",
              entityType: "FundAllocation",
              entityId: allocation.id,
              before: { status: "PENDING" },
              after: {
                status: "REJECTED",
                decisionNote: data.decisionNote ?? null,
              },
            },
          });

          return { allocation: rejected, journal: null };
        }

        if (allocation.budget.status !== "ACTIVE") {
          throw new Error("BUDGET_NOT_ACTIVE");
        }

        if (
          allocation.currency.toUpperCase() !==
          allocation.budget.currency.toUpperCase()
        ) {
          throw new Error("CURRENCY_MISMATCH");
        }

        const approved = await tx.fundAllocation.aggregate({
          where: {
            organizationId: data.organizationId,
            budgetId: allocation.budgetId,
            status: "APPROVED",
          },
          _sum: { amount: true },
        });

        const budgetMinor = toMinorUnits(
          allocation.budget.amount.toString(),
        );
        const allocatedMinor = toMinorUnits(
          approved._sum.amount?.toString() ?? "0",
        );
        const requestedMinor = toMinorUnits(allocation.amount.toString());

        if (
          budgetMinor === null ||
          allocatedMinor === null ||
          requestedMinor === null
        ) {
          throw new Error("INVALID_FINANCIAL_AMOUNT");
        }

        const available = availableBudgetMinor(
          budgetMinor,
          allocatedMinor,
        );

        if (available === null || requestedMinor > available) {
          throw new Error("INSUFFICIENT_BUDGET");
        }

        const journal = await tx.financialLedgerJournal.create({
          data: {
            organizationId: data.organizationId,
            idempotencyKey: journalKey!,
            description: `Approved fund allocation: ${allocation.purpose}`,
            reference: allocation.id,
          },
        });

        const description = `Fund allocation ${allocation.id}`;

        const entries = [
          {
            organizationId: data.organizationId,
            journalId: journal.id,
            budgetId: allocation.budgetId,
            projectId: allocation.projectId,
            taskId: allocation.taskId,
            actorId: result.access.membershipId,
            entryType: "ALLOCATION" as const,
            direction: "DEBIT" as const,
            accountCode: "BUDGET_AVAILABLE",
            amount: allocation.amount,
            currency: allocation.currency,
            description,
            idempotencyKey: `${journal.id}:debit`,
          },
          {
            organizationId: data.organizationId,
            journalId: journal.id,
            budgetId: allocation.budgetId,
            projectId: allocation.projectId,
            taskId: allocation.taskId,
            actorId: result.access.membershipId,
            entryType: "ALLOCATION" as const,
            direction: "CREDIT" as const,
            accountCode: "ALLOCATED_FUNDS",
            amount: allocation.amount,
            currency: allocation.currency,
            description,
            idempotencyKey: `${journal.id}:credit`,
          },
        ];

        const journalPostings = entries.map((entry) => ({
          accountCode: entry.accountCode,
          direction: entry.direction,
          amountMinor: toMinorUnits(entry.amount.toString()) ?? 0,
        }));

        if (!isBalancedJournal(journalPostings)) {
          throw new Error("UNBALANCED_JOURNAL");
        }

        const createdEntries = await Promise.all(
          entries.map((entry) =>
            tx.financialLedgerEntry.create({ data: entry }),
          ),
        );

        const approvedAllocation = await tx.fundAllocation.update({
          where: { id: allocation.id },
          data: {
            status: "APPROVED",
            approvedById: result.access.membershipId,
            approvedAt: new Date(),
            decisionNote: data.decisionNote ?? null,
          },
        });

        await tx.auditEvent.create({
          data: {
            organizationId: data.organizationId,
            actorId: result.access.membershipId,
            action: "FUND_ALLOCATION_APPROVED",
            entityType: "FundAllocation",
            entityId: allocation.id,
            before: { status: "PENDING" },
            after: {
              status: "APPROVED",
              amount: allocation.amount.toString(),
              currency: allocation.currency,
              journalId: journal.id,
              debitAccount: "BUDGET_AVAILABLE",
              creditAccount: "ALLOCATED_FUNDS",
            },
          },
        });

        return {
          allocation: approvedAllocation,
          journal: {
            id: journal.id,
            entries: createdEntries,
          },
        };
      },
      { isolationLevel: "Serializable" },
    );

    return NextResponse.json({
      allocation: serializeAllocation(outcome.allocation),
      journal: outcome.journal
        ? {
            id: outcome.journal.id,
            entries: outcome.journal.entries.map((entry) => ({
              accountCode: entry.accountCode,
              direction: entry.direction,
              amount: entry.amount.toString(),
            })),
          }
        : null,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";

    const knownErrors: Record<string, { status: number; error: string }> = {
      ALLOCATION_NOT_FOUND: { status: 404, error: "Allocation not found." },
      ALLOCATION_ALREADY_DECIDED: {
        status: 409,
        error: "Allocation has already received a decision.",
      },
      BUDGET_NOT_ACTIVE: {
        status: 409,
        error: "The allocation budget is no longer active.",
      },
      CURRENCY_MISMATCH: {
        status: 409,
        error: "Allocation and budget currencies do not match.",
      },
      INVALID_FINANCIAL_AMOUNT: {
        status: 400,
        error: "Financial amount could not be safely processed.",
      },
      INSUFFICIENT_BUDGET: {
        status: 409,
        error: "Insufficient unallocated budget for this request.",
      },
    };

    if (knownErrors[message]) {
      const response = knownErrors[message];
      return NextResponse.json(
        { error: response.error },
        { status: response.status },
      );
    }

    const code =
      typeof error === "object" && error !== null && "code" in error
        ? String(error.code)
        : "";

    if (code === "P2034" || code === "P2002") {
      return NextResponse.json(
        {
          error:
            "A concurrent financial update or duplicate request was detected. Refresh the allocation before retrying.",
        },
        { status: 409 },
      );
    }

    console.error("Allocation decision failed.", {
      organizationId: data.organizationId,
      allocationId: data.allocationId,
      action: data.action,
      code,
    });

    return NextResponse.json(
      { error: "Unable to process allocation decision." },
      { status: 500 },
    );
  }
}
