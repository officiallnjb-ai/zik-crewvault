import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";
import {
  decideTaskAccess,
  hasPermission,
  type MemberRole,
  type Permission,
  type TaskAction,
} from "@/lib/permissions";

export type { MemberRole, Permission, TaskAction };

export async function getActiveOrganizationMembership(organizationId: string) {
  if (!organizationId || organizationId.length > 128) return null;

  const user = await getCurrentUser();
  if (!user) return null;

  const membership = user.memberships.find(
    (item) =>
      item.organization.id === organizationId &&
      item.status === "ACTIVE",
  );

  if (!membership) return null;

  return {
    userId: user.id,
    membershipId: membership.id,
    organizationId: membership.organization.id,
    role: membership.role as MemberRole,
  };
}

export async function hasOrganizationPermission(
  organizationId: string,
  permission: Permission,
): Promise<boolean> {
  const access = await getActiveOrganizationMembership(organizationId);
  return access ? hasPermission(access.role, permission) : false;
}

export async function authorizeOrganizationAction(
  organizationId: string,
  permission: Permission,
) {
  const access = await getActiveOrganizationMembership(organizationId);

  if (!access) {
    return {
      allowed: false as const,
      reason: "UNAUTHENTICATED_OR_NO_ACTIVE_MEMBERSHIP",
    };
  }

  if (!hasPermission(access.role, permission)) {
    return {
      allowed: false as const,
      reason: "INSUFFICIENT_PERMISSIONS",
      access,
    };
  }

  return { allowed: true as const, access };
}

/**
 * Checks task ownership, organisation consistency and the requested action.
 * Related project, budget and assignee records must belong to this organisation.
 */
export async function authorizeTaskAccess(
  organizationId: string,
  taskId: string,
  action: TaskAction,
) {
  const access = await getActiveOrganizationMembership(organizationId);

  if (!access || !taskId || taskId.length > 128) {
    return {
      allowed: false as const,
      reason: "UNAUTHENTICATED_OR_NO_ACTIVE_MEMBERSHIP",
    };
  }

  const task = await prisma.task.findFirst({
    where: { id: taskId, organizationId },
    select: {
      id: true,
      organizationId: true,
      assignedToId: true,
      projectId: true,
      budgetId: true,
      project: { select: { organizationId: true } },
      budget: { select: { organizationId: true } },
      assignee: {
        select: { organizationId: true, status: true },
      },
    },
  });

  if (!task) {
    return { allowed: false as const, reason: "TASK_NOT_FOUND" };
  }

  if (
    task.project.organizationId !== organizationId ||
    (task.budgetId !== null &&
      task.budget?.organizationId !== organizationId) ||
    (task.assignedToId !== null &&
      (!task.assignee ||
        task.assignee.organizationId !== organizationId ||
        task.assignee.status !== "ACTIVE"))
  ) {
    return { allowed: false as const, reason: "TASK_RELATIONSHIP_INVALID" };
  }

  const allowed = decideTaskAccess(
    access.role,
    access.membershipId,
    task.assignedToId,
    action,
  );

  return {
    allowed,
    reason: allowed ? undefined : "TASK_ACCESS_DENIED",
    access,
    task: allowed ? task : undefined,
  };
}

/** Employees can only see projects containing their own assigned tasks. */
export async function authorizeProjectAccess(
  organizationId: string,
  projectId: string,
) {
  const access = await getActiveOrganizationMembership(organizationId);

  if (!access || !projectId || projectId.length > 128) {
    return {
      allowed: false as const,
      reason: "UNAUTHENTICATED_OR_NO_ACTIVE_MEMBERSHIP",
    };
  }

  if (!hasPermission(access.role, "projects:read")) {
    return { allowed: false as const, reason: "PROJECT_ACCESS_DENIED" };
  }

  const project = await prisma.project.findFirst({
    where: {
      id: projectId,
      organizationId,
      ...(access.role === "EMPLOYEE"
        ? {
            tasks: {
              some: { assignedToId: access.membershipId },
            },
          }
        : {}),
    },
    select: {
      id: true,
      organizationId: true,
      name: true,
      status: true,
    },
  });

  if (!project) {
    return { allowed: false as const, reason: "PROJECT_NOT_FOUND" };
  }

  return { allowed: true as const, access, project };
}
