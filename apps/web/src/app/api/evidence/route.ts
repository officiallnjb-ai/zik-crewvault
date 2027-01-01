import { createHash, randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { authorizeTaskAccess, authorizeOrganizationAction, getActiveOrganizationMembership } from "@/lib/authorization";
import { hasSameOrigin } from "@/lib/auth";
import { deletePrivateObject, putPrivateObject } from "@/lib/object-storage";
import { MAX_EVIDENCE_FILE_SIZE, hasValidEvidenceSignature, sanitizeEvidenceFilename } from "@/lib/evidence-validation";

export const runtime = "nodejs";


const REVIEW_SCHEMA = z.object({
  organizationId: z.string().min(1).max(128),
  evidenceId: z.string().min(1).max(128),
  status: z.enum(["ACCEPTED", "REJECTED"]),
  assessmentNote: z.string().trim().max(1000).nullable().optional(),
}).strict();

function denied(reason: string) {
  return NextResponse.json({ error: "Access denied." }, {
    status: reason === "UNAUTHENTICATED_OR_NO_ACTIVE_MEMBERSHIP" ? 401 : 403,
  });
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const organizationId = url.searchParams.get("organizationId") ?? "";
  const taskId = url.searchParams.get("taskId");
  const access = await getActiveOrganizationMembership(organizationId);
  if (!access) return denied("UNAUTHENTICATED_OR_NO_ACTIVE_MEMBERSHIP");

  const allowed = await authorizeOrganizationAction(organizationId, "evidence:read");
  if (!allowed.allowed) return denied(allowed.reason);

  const employee = access.role === "EMPLOYEE";
  const evidence = await prisma.evidence.findMany({
    where: {
      organizationId,
      ...(taskId ? { taskId } : {}),
      ...(employee ? { uploadedById: access.membershipId, task: { assignedToId: access.membershipId } } : {}),
    },
    select: {
      id: true,
      taskId: true,
      fileName: true,
      mimeType: true,
      sha256: true,
      status: true,
      assessmentNote: true,
      createdAt: true,
      uploadedById: true,
      task: { select: { id: true, title: true, assignedToId: true } },
      uploader: { select: { user: { select: { name: true, email: true } } } },
    },
    orderBy: { createdAt: "desc" },
    take: 200,
  });

  return NextResponse.json({ evidence });
}

export async function POST(request: Request) {
  if (!hasSameOrigin(request)) {
    return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  }

  const contentLength = Number(request.headers.get("content-length") ?? 0);
  if (contentLength > MAX_EVIDENCE_FILE_SIZE + 64 * 1024) {
    return NextResponse.json({ error: "Evidence file exceeds the 10 MB limit." }, { status: 413 });
  }

  let form: FormData;
  try { form = await request.formData(); }
  catch { return NextResponse.json({ error: "Invalid multipart upload." }, { status: 400 }); }

  const organizationId = String(form.get("organizationId") ?? "");
  const taskId = String(form.get("taskId") ?? "");
  const file = form.get("file");
  if (!(file instanceof File) || !taskId) {
    return NextResponse.json({ error: "A task and evidence file are required." }, { status: 400 });
  }
  if (file.size < 1 || file.size > MAX_EVIDENCE_FILE_SIZE) {
    return NextResponse.json({ error: "Evidence file must be between 1 byte and 10 MB." }, { status: 413 });
  }

  const taskAccess = await authorizeTaskAccess(organizationId, taskId, "submit_evidence");
  if (!taskAccess.allowed) return denied(taskAccess.reason ?? "FORBIDDEN");
  const task = await prisma.task.findFirst({
    where: { id: taskId, organizationId, assignedToId: taskAccess.access.membershipId },
    select: { status: true },
  });
  if (!task || task.status === "COMPLETED" || task.status === "CANCELLED") {
    return NextResponse.json({ error: "Evidence cannot be added to a completed or cancelled task." }, { status: 409 });
  }

  const bytes = Buffer.from(await file.arrayBuffer());
  if (!hasValidEvidenceSignature(file.type, bytes)) {
    return NextResponse.json({ error: "Unsupported file type or file signature. Upload PDF, PNG, JPEG, WebP or plain text." }, { status: 415 });
  }

  const storageKey = randomBytes(32).toString("hex");
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  try {
    await putPrivateObject("evidence", storageKey, bytes, file.type);
  } catch (error) {
    console.error("Evidence object upload failed:", error);
    return NextResponse.json({ error: "Private file storage is temporarily unavailable." }, { status: 503 });
  }

  try {
    const evidence = await prisma.$transaction(async (tx) => {
      const created = await tx.evidence.create({
        data: {
          organizationId,
          taskId,
          uploadedById: taskAccess.access.membershipId,
          storageKey,
          fileName: sanitizeEvidenceFilename(file.name),
          mimeType: file.type,
          sha256,
          status: "SUBMITTED",
        },
        select: {
          id: true, taskId: true, fileName: true, mimeType: true,
          sha256: true, status: true, createdAt: true,
        },
      });
      await tx.auditEvent.create({
        data: {
          organizationId,
          actorId: taskAccess.access.membershipId,
          action: "TASK_EVIDENCE_SUBMITTED",
          entityType: "Evidence",
          entityId: created.id,
          after: { taskId, fileName: created.fileName, mimeType: created.mimeType, sha256, status: created.status },
        },
      });
      return created;
    });
    return NextResponse.json({ evidence }, { status: 201 });
  } catch (error) {
    await deletePrivateObject("evidence", storageKey).catch((cleanupError) => console.error("Evidence object cleanup failed:", cleanupError));
    throw error;
  }
}

export async function PATCH(request: Request) {
  if (!hasSameOrigin(request)) {
    return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  }
  let body: unknown;
  try { body = await request.json(); }
  catch { return NextResponse.json({ error: "Invalid JSON." }, { status: 400 }); }
  const parsed = REVIEW_SCHEMA.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid evidence review.", details: parsed.error.flatten() }, { status: 400 });
  }
  const data = parsed.data;
  const access = await authorizeOrganizationAction(data.organizationId, "evidence:review");
  if (!access.allowed) return denied(access.reason);

  const existing = await prisma.evidence.findFirst({
    where: { id: data.evidenceId, organizationId: data.organizationId },
    select: { id: true, taskId: true, status: true },
  });
  if (!existing) return NextResponse.json({ error: "Evidence not found." }, { status: 404 });
  if (existing.status === "ACCEPTED" || existing.status === "REJECTED") {
    return NextResponse.json({ error: "This evidence has already been reviewed." }, { status: 409 });
  }

  const updated = await prisma.$transaction(async (tx) => {
    const evidence = await tx.evidence.update({
      where: { id: existing.id },
      data: { status: data.status, assessmentNote: data.assessmentNote ?? null },
      select: { id: true, taskId: true, fileName: true, status: true, assessmentNote: true, updatedAt: true },
    });
    await tx.auditEvent.create({
      data: {
        organizationId: data.organizationId,
        actorId: access.access.membershipId,
        action: data.status === "ACCEPTED" ? "TASK_EVIDENCE_ACCEPTED" : "TASK_EVIDENCE_REJECTED",
        entityType: "Evidence",
        entityId: evidence.id,
        before: { status: existing.status },
        after: { status: evidence.status, assessmentNote: evidence.assessmentNote },
      },
    });
    return evidence;
  });
  return NextResponse.json({ evidence: updated });
}
