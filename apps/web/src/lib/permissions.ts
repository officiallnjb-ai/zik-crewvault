export type MemberRole =
  | "OWNER" | "ADMIN" | "MANAGER" | "FINANCE" | "EMPLOYEE" | "VIEWER";

export type Permission =
  | "organization:manage" | "members:manage"
  | "projects:read" | "projects:create" | "projects:update" | "projects:approve"
  | "budgets:read" | "budgets:create" | "budgets:approve"
  | "allocations:request"
  | "expenses:read" | "expenses:submit" | "expenses:review"
  | "tasks:read_all" | "tasks:read_assigned" | "tasks:create" | "tasks:assign"
  | "tasks:update_assigned" | "tasks:review"
  | "evidence:read" | "evidence:submit" | "evidence:review"
  | "finance:read" | "finance:manage" | "cards:manage"
  | "reports:read" | "audit:read";

export const ROLE_PERMISSIONS = {
  OWNER: [
    "expenses:read", "expenses:submit", "expenses:review",
    "organization:manage", "members:manage",
    "projects:read", "projects:create", "projects:update", "projects:approve",
    "budgets:read", "budgets:create", "budgets:approve",
    "allocations:request",
    "tasks:read_all", "tasks:create", "tasks:assign", "tasks:review",
    "evidence:read", "evidence:review",
    "finance:read", "finance:manage", "cards:manage",
    "reports:read", "audit:read",
  ],
  ADMIN: [
    "expenses:read", "expenses:review",
    "members:manage",
    "projects:read", "projects:create", "projects:update",
    "budgets:read", "budgets:create", "allocations:request",
    "tasks:read_all", "tasks:create", "tasks:assign",
    "evidence:read", "finance:read", "reports:read", "audit:read",
  ],
  MANAGER: [
    "expenses:read", "expenses:review",
    "projects:read", "projects:create", "projects:update",
    "budgets:read", "budgets:create", "allocations:request",
    "tasks:read_all", "tasks:create", "tasks:assign", "tasks:review",
    "evidence:read", "evidence:review", "reports:read",
  ],
  FINANCE: [
    "expenses:read", "expenses:review",
    "projects:read", "budgets:read",
    "evidence:read", "finance:read", "finance:manage",
    "allocations:request",
    "reports:read", "audit:read",
  ],
  EMPLOYEE: [
    "expenses:read", "expenses:submit",
    "projects:read", "tasks:read_assigned", "tasks:update_assigned",
    "evidence:read", "evidence:submit",
  ],
  VIEWER: [
    "expenses:read",
    "projects:read", "budgets:read", "tasks:read_all",
    "evidence:read", "finance:read", "reports:read",
  ],
} as const satisfies Record<MemberRole, readonly Permission[]>;

export type TaskAction =
  | "read" | "update_assigned" | "submit_evidence" | "review";

export function hasPermission(role: MemberRole, permission: Permission): boolean {
  return (ROLE_PERMISSIONS[role] as readonly Permission[]).includes(permission);
}

export function decideTaskAccess(
  role: MemberRole,
  membershipId: string,
  assignedToId: string | null,
  action: TaskAction,
): boolean {
  switch (action) {
    case "read":
      return hasPermission(role, "tasks:read_all") ||
        (role === "EMPLOYEE" &&
          hasPermission(role, "tasks:read_assigned") &&
          assignedToId === membershipId);

    case "update_assigned":
      return role === "EMPLOYEE" &&
        hasPermission(role, "tasks:update_assigned") &&
        assignedToId === membershipId;

    case "submit_evidence":
      return role === "EMPLOYEE" &&
        hasPermission(role, "evidence:submit") &&
        assignedToId === membershipId;

    case "review":
      return hasPermission(role, "tasks:review");
  }
}
