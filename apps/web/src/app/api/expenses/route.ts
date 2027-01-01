
import { createHash, randomBytes } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { authorizeOrganizationAction } from "@/lib/authorization";
import { hasSameOrigin } from "@/lib/auth";
import { deletePrivateObject, putPrivateObject } from "@/lib/object-storage";
import { hasValidEvidenceSignature } from "@/lib/evidence-validation";
import { resolveExpenseTransition } from "@/lib/expense-approval-history";
import {
  MAX_RECEIPT_SIZE,
  parseExpenseAmount,
  sanitizeReceiptName,
  validExpenseText,
} from "@/lib/expense-validation";

export const runtime = "nodejs";

function fail(error: string, status = 400) {
  return NextResponse.json({ error }, { status });
}

export async function GET(request: NextRequest) {
  const organizationId = request.nextUrl.searchParams.get("organizationId") || "";
  const auth = await authorizeOrganizationAction(organizationId, "expenses:read");
  if (!auth.allowed) return fail("Not authorized to view expenses.", 403);

  const where = {
    organizationId,
    ...(auth.access.role === "EMPLOYEE"
      ? { submittedById: auth.access.membershipId }
      : {}),
  };

  const expenses = await prisma.expense.findMany({
    where,
    select: {
      id: true,
      projectId: true,
      taskId: true,
      budgetId: true,
      amount: true,
      currency: true,
      category: true,
      description: true,
      spentAt: true,
      status: true,
      createdAt: true,
      updatedAt: true,
      receiptFileName: true,
      reviewNote: true,
      decisionNote: true,
    },
    orderBy: { createdAt: "desc" },
    take: 200,
  });

  return NextResponse.json({ expenses });
}

export async function POST(request: NextRequest) {
  if (!hasSameOrigin(request)) return fail("Invalid request origin.", 403);

  const length = Number(request.headers.get("content-length") || 0);
  if (length > MAX_RECEIPT_SIZE + 128 * 1024) {
    return fail("Upload exceeds the allowed size.", 413);
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return fail("Invalid multipart submission.");
  }

  const organizationId = String(form.get("organizationId") || "");
  const auth = await authorizeOrganizationAction(organizationId, "expenses:submit");
  if (!auth.allowed) return fail("Not authorized to submit expenses.", 403);

  const amount = parseExpenseAmount(form.get("amount"));
  const currency = String(form.get("currency") || "USD").trim().toUpperCase();
  const category = String(form.get("category") || "").trim();
  const description = String(form.get("description") || "").trim();
  const spentAtRaw = String(form.get("spentAt") || "");
  const spentAt = new Date(spentAtRaw);
  const projectId = String(form.get("projectId") || "").trim() || null;
  const taskId = String(form.get("taskId") || "").trim() || null;
  const budgetId = String(form.get("budgetId") || "").trim() || null;
  const idempotencyHeader = request.headers.get("Idempotency-Key") || "";

  if (!amount) return fail("Enter a valid positive amount with at most two decimal places.");
  if (!/^[A-Z]{3}$/.test(currency)) return fail("Currency must be a three-letter code.");
  if (!validExpenseText(category, 2, 60)) return fail("Category must be 2–60 characters.");
  if (!validExpenseText(description, 3, 1000)) return fail("Description must be 3–1000 characters.");
  if (!spentAtRaw || Number.isNaN(spentAt.getTime())) return fail("Enter a valid expense date.");
  if (!/^[\w:.-]{8,128}$/.test(idempotencyHeader)) {
    return fail("A valid Idempotency-Key header is required.");
  }

  // Validate every optional relationship against the same organization.
  let project: { id: string } | null = null;
  let budget: { id: string; projectId: string | null } | null = null;
  let task: { id: string; projectId: string; budgetId: string | null } | null = null;

  if (projectId) {
    project = await prisma.project.findFirst({
      where: { id: projectId, organizationId },
      select: { id: true },
    });
    if (!project) return fail("Selected project does not belong to this organization.", 403);
  }

  if (budgetId) {
    budget = await prisma.budget.findFirst({
      where: { id: budgetId, organizationId },
      select: { id: true, projectId: true },
    });
    if (!budget) return fail("Selected budget does not belong to this organization.", 403);
    if (projectId && budget.projectId && budget.projectId !== projectId) {
      return fail("The selected budget belongs to a different project.");
    }
  }

  if (taskId) {
    task = await prisma.task.findFirst({
      where: { id: taskId, organizationId },
      select: { id: true, projectId: true, budgetId: true },
    });
    if (!task) return fail("Selected task does not belong to this organization.", 403);
    if (projectId && task.projectId !== projectId) return fail("Task and project do not match.");
    if (budgetId && task.budgetId !== budgetId) return fail("Task and budget do not match.");
    if (budget && task.budgetId && task.budgetId !== budget.id) {
      return fail("Task is associated with a different budget.");
    }
  }

  const idempotencyKey = createHash("sha256")
    .update(`${organizationId}:${idempotencyHeader}`)
    .digest("hex");

  const existing = await prisma.expense.findUnique({
    where: { organizationId_idempotencyKey: { organizationId, idempotencyKey } },
  });
  if (existing) {
    const sameRequest =
      existing.submittedById === auth.access.membershipId &&
      Number(existing.amount) === Number(amount) &&
      existing.currency === currency &&
      existing.category === category &&
      existing.description === description &&
      existing.spentAt.getTime() === spentAt.getTime() &&
      existing.projectId === projectId &&
      existing.taskId === taskId &&
      existing.budgetId === budgetId;

    if (!sameRequest) {
      return fail("This idempotency key was already used for a different expense submission.", 409);
    }
    return NextResponse.json({ expense: existing, replayed: true });
  }

  const receipt = form.get("receipt");
  let storageKey: string | null = null;
  let receiptName: string | null = null;
  let receiptMime: string | null = null;
  let receiptHash: string | null = null;

  if (receipt instanceof File && receipt.size > 0) {
    if (receipt.size > MAX_RECEIPT_SIZE) return fail("Receipt must be 10 MB or smaller.", 413);
    const bytes = Buffer.from(await receipt.arrayBuffer());
    if (!hasValidEvidenceSignature(receipt.type, bytes)) {
      return fail("Unsupported or invalid receipt file. Use PDF, PNG, JPEG, WebP, or plain text.");
    }
    const objectKey = randomBytes(32).toString("hex");
    storageKey = objectKey;
    receiptName = sanitizeReceiptName(receipt.name);
    receiptMime = receipt.type;
    receiptHash = createHash("sha256").update(bytes).digest("hex");
    try {
      await putPrivateObject("expenses", objectKey, bytes, receipt.type);
    } catch (error) {
      console.error("Receipt object upload failed:", error);
      return fail("Private file storage is temporarily unavailable.", 503);
    }
  } else if (receipt && !(receipt instanceof File)) {
    return fail("Invalid receipt upload.");
  }

  try {
    const expense = await prisma.$transaction(async (tx) => {
      const created = await tx.expense.create({
        data: {
          organizationId,
          projectId,
          taskId,
          budgetId,
          submittedById: auth.access.membershipId,
          amount,
          currency,
          category,
          description,
          spentAt,
          idempotencyKey,
          receiptStorageKey: storageKey,
          receiptFileName: receiptName,
          receiptMimeType: receiptMime,
          receiptSha256: receiptHash,
        },
      });

      await tx.expenseApprovalEvent.create({
        data: {
          expenseId: created.id,
          organizationId,
          actorMembershipId: auth.access.membershipId,
          actorRole: auth.access.role,
          action: "SUBMITTED",
          previousStatus: null,
          newStatus: "SUBMITTED",
        },
      });

      await tx.auditEvent.create({
        data: {
          organizationId,
          actorId: auth.access.membershipId,
          action: "EXPENSE_SUBMITTED",
          entityType: "Expense",
          entityId: created.id,
          after: {
            amount,
            currency,
            category,
            projectId,
            taskId,
            budgetId,
            receiptSha256: receiptHash,
          },
        },
      });
      return created;
    }, { isolationLevel: "Serializable" });

    return NextResponse.json({ expense }, { status: 201 });
  } catch (error) {
    if (storageKey) await deletePrivateObject("expenses", storageKey).catch((cleanupError) => console.error("Receipt object cleanup failed:", cleanupError));
    const duplicate = await prisma.expense.findUnique({
      where: { organizationId_idempotencyKey: { organizationId, idempotencyKey } },
    }).catch(() => null);
    if (duplicate) {
      const sameRequest =
        duplicate.submittedById === auth.access.membershipId &&
        Number(duplicate.amount) === Number(amount) &&
        duplicate.currency === currency &&
        duplicate.category === category &&
        duplicate.description === description &&
        duplicate.spentAt.getTime() === spentAt.getTime() &&
        duplicate.projectId === projectId &&
        duplicate.taskId === taskId &&
        duplicate.budgetId === budgetId;

      if (sameRequest) {
        return NextResponse.json({ expense: duplicate, replayed: true });
      }
      return fail("This idempotency key was already used for a different expense submission.", 409);
    }
    console.error("Expense submission failed:", error);
    return fail("Unable to save expense submission.", 500);
  }
}

export async function PATCH(request: NextRequest) {
  if (!hasSameOrigin(request)) return fail("Invalid request origin.", 403);

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return fail("Invalid JSON body.");
  }

  const organizationId = typeof body.organizationId === "string" ? body.organizationId : "";
  const expenseId = typeof body.expenseId === "string" ? body.expenseId : "";
  const action = body.action;
  const note = typeof body.note === "string" ? body.note.trim() : "";

  if (!expenseId || expenseId.length > 128) return fail("Invalid expense reference.");

  const permission = action === "review" ? "expenses:review" : "finance:manage";
  if (!["review", "approve", "reject"].includes(String(action))) return fail("Invalid expense action.");
  const expenseAction = action as "review" | "approve" | "reject";

  const auth = await authorizeOrganizationAction(organizationId, permission);
  if (!auth.allowed) return fail("Not authorized to perform this expense action.", 403);
  if (action === "reject" && !validExpenseText(note, 3, 500)) {
    return fail("A rejection reason of 3–500 characters is required.");
  }
  if (note.length > 500) return fail("Note is too long.");

  try {
    const result = await prisma.$transaction(async (tx) => {
      const before = await tx.expense.findFirst({
        where: { id: expenseId, organizationId },
      });
      if (!before) throw new Error("EXPENSE_NOT_FOUND");

      const transition = resolveExpenseTransition(before.status, expenseAction);
      if (!transition && expenseAction === "review") throw new Error("EXPENSE_INVALID_STATE");
      if (!transition) throw new Error("EXPENSE_MUST_BE_REVIEWED_FIRST");

      const changed = await tx.expense.updateMany({
        where: {
          id: expenseId,
          organizationId,
          status: before.status,
        },
        data: action === "review"
          ? {
              status: "REVIEWED",
              reviewedById: auth.access.membershipId,
              reviewedAt: new Date(),
              reviewNote: note || null,
            }
          : {
              status: transition.newStatus,
              decidedById: auth.access.membershipId,
              decidedAt: new Date(),
              decisionNote: note || null,
            },
      });
      if (changed.count !== 1) throw new Error("EXPENSE_CONCURRENT_CHANGE");

      const after = await tx.expense.findFirstOrThrow({
        where: { id: expenseId, organizationId },
      });

      await tx.expenseApprovalEvent.create({
        data: {
          expenseId,
          organizationId,
          actorMembershipId: auth.access.membershipId,
          actorRole: auth.access.role,
          action: transition.eventAction,
          previousStatus: transition.previousStatus,
          newStatus: transition.newStatus,
          note: note || null,
        },
      });

      await tx.auditEvent.create({
        data: {
          organizationId,
          actorId: auth.access.membershipId,
          action: action === "review"
            ? "EXPENSE_REVIEWED"
            : action === "approve" ? "EXPENSE_APPROVED" : "EXPENSE_REJECTED",
          entityType: "Expense",
          entityId: expenseId,
          before: { status: before.status },
          after: { status: after.status, note },
        },
      });
      return after;
    }, { isolationLevel: "Serializable" });

    return NextResponse.json({ expense: result });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message === "EXPENSE_NOT_FOUND") return fail("Expense not found.", 404);
    if (message === "EXPENSE_INVALID_STATE") return fail("Only submitted expenses can be reviewed.", 409);
    if (message === "EXPENSE_MUST_BE_REVIEWED_FIRST") return fail("Expense must be reviewed before financial approval.", 409);
    if (message === "EXPENSE_CONCURRENT_CHANGE") return fail("Expense changed concurrently. Refresh and try again.", 409);
    console.error("Expense decision failed:", error);
    return fail("Unable to update expense.", 500);
  }
}
