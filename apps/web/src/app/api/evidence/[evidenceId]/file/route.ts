import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { authorizeOrganizationAction, getActiveOrganizationMembership } from "@/lib/authorization";
import { getPrivateObject } from "@/lib/object-storage";

export const runtime = "nodejs";



export async function GET(
  _request: Request,
  context: { params: Promise<{ evidenceId: string }> },
) {
  const { evidenceId } = await context.params;
  const evidence = await prisma.evidence.findFirst({
    where: { id: evidenceId },
    select: {
      id: true, organizationId: true, taskId: true, uploadedById: true,
      storageKey: true, fileName: true, mimeType: true,
    },
  });
  if (!evidence) return NextResponse.json({ error: "Evidence not found." }, { status: 404 });

  const access = await getActiveOrganizationMembership(evidence.organizationId);
  if (!access) return NextResponse.json({ error: "Access denied." }, { status: 403 });

  const permission = await authorizeOrganizationAction(evidence.organizationId, "evidence:read");
  if (!permission.allowed) return NextResponse.json({ error: "Access denied." }, { status: 403 });

  if (access.role === "EMPLOYEE" &&
      (evidence.uploadedById !== access.membershipId || !evidence.taskId)) {
    return NextResponse.json({ error: "Access denied." }, { status: 403 });
  }

  if (access.role === "EMPLOYEE") {
    const task = await prisma.task.findFirst({
      where: { id: evidence.taskId!, organizationId: evidence.organizationId, assignedToId: access.membershipId },
      select: { id: true },
    });
    if (!task) return NextResponse.json({ error: "Access denied." }, { status: 403 });
  }

  // storageKey is generated server-side as 64 lowercase hex characters.
  if (!/^[a-f0-9]{64}$/.test(evidence.storageKey)) {
    return NextResponse.json({ error: "Stored evidence reference is invalid." }, { status: 500 });
  }

  let bytes: Buffer | null;
  try { bytes = await getPrivateObject("evidence", evidence.storageKey); }
  catch (error) { console.error("Evidence download failed:", error); return NextResponse.json({ error: "Evidence file is temporarily unavailable." }, { status: 503 }); }
  if (!bytes) return NextResponse.json({ error: "Evidence file is unavailable." }, { status: 404 });

  const safeFileName = evidence.fileName.replace(/["\\\r\n]/g, "_");
  return new Response(new Uint8Array(bytes), {
    headers: {
      "Content-Type": evidence.mimeType,
      "Content-Length": String(bytes.length),
      "Content-Disposition": `attachment; filename="${safeFileName}"`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
    },
  });
}
