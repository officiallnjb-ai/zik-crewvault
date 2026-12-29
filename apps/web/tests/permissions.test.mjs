import test from "node:test";
import assert from "node:assert/strict";
import {
  ROLE_PERMISSIONS,
  hasPermission,
  decideTaskAccess,
} from "../src/lib/permissions.ts";

const roles = ["OWNER", "ADMIN", "MANAGER", "FINANCE", "EMPLOYEE", "VIEWER"];

test("every supported role has a permission list", () => {
  for (const role of roles) {
    assert.ok(Array.isArray(ROLE_PERMISSIONS[role]));
  }
});

test("only owner can approve projects and budgets", () => {
  for (const role of roles) {
    assert.equal(hasPermission(role, "projects:approve"), role === "OWNER");
    assert.equal(hasPermission(role, "budgets:approve"), role === "OWNER");
  }
});

test("only owner can manage organisation and cards", () => {
  for (const role of roles) {
    assert.equal(hasPermission(role, "organization:manage"), role === "OWNER");
    assert.equal(hasPermission(role, "cards:manage"), role === "OWNER");
  }
});

test("manager and owner can review tasks and evidence", () => {
  for (const role of roles) {
    const reviewer = role === "OWNER" || role === "MANAGER";
    assert.equal(hasPermission(role, "tasks:review"), reviewer);
    assert.equal(hasPermission(role, "evidence:review"), reviewer);
  }
});

test("admin can administer members but cannot approve projects or review evidence", () => {
  assert.equal(hasPermission("ADMIN", "members:manage"), true);
  assert.equal(hasPermission("ADMIN", "projects:create"), true);
  assert.equal(hasPermission("ADMIN", "projects:approve"), false);
  assert.equal(hasPermission("ADMIN", "evidence:review"), false);
});

test("finance cannot create or review operational tasks", () => {
  assert.equal(hasPermission("FINANCE", "finance:read"), true);
  assert.equal(hasPermission("FINANCE", "finance:manage"), true);
  assert.equal(hasPermission("FINANCE", "tasks:create"), false);
  assert.equal(hasPermission("FINANCE", "tasks:review"), false);
});

test("employee can read only assigned tasks", () => {
  assert.equal(decideTaskAccess("EMPLOYEE", "member-a", "member-a", "read"), true);
  assert.equal(decideTaskAccess("EMPLOYEE", "member-a", "member-b", "read"), false);
  assert.equal(decideTaskAccess("EMPLOYEE", "member-a", null, "read"), false);
});

test("employee can update only their assigned task", () => {
  assert.equal(decideTaskAccess("EMPLOYEE", "member-a", "member-a", "update_assigned"), true);
  assert.equal(decideTaskAccess("EMPLOYEE", "member-a", "member-b", "update_assigned"), false);
  assert.equal(decideTaskAccess("MANAGER", "manager-a", "member-a", "update_assigned"), false);
});

test("only assigned employees can submit task evidence", () => {
  assert.equal(decideTaskAccess("EMPLOYEE", "member-a", "member-a", "submit_evidence"), true);
  assert.equal(decideTaskAccess("EMPLOYEE", "member-a", "member-b", "submit_evidence"), false);
  assert.equal(decideTaskAccess("MANAGER", "manager-a", "member-a", "submit_evidence"), false);
  assert.equal(decideTaskAccess("OWNER", "owner-a", "member-a", "submit_evidence"), false);
});

test("only owner and manager can review task submissions", () => {
  for (const role of roles) {
    assert.equal(
      decideTaskAccess(role, "any-member", "worker-member", "review"),
      role === "OWNER" || role === "MANAGER",
    );
  }
});

test("read-all roles can read tasks without being assigned", () => {
  for (const role of ["OWNER", "ADMIN", "MANAGER", "VIEWER"]) {
    assert.equal(decideTaskAccess(role, "other-member", "worker-member", "read"), true);
  }
  assert.equal(decideTaskAccess("FINANCE", "finance-member", "worker-member", "read"), false);
});

test("allocation requests are separate from financial approval", () => {
  for (const role of roles) {
    const canRequest = ["OWNER", "ADMIN", "MANAGER", "FINANCE"].includes(role);
    const canApprove = ["OWNER", "FINANCE"].includes(role);

    assert.equal(hasPermission(role, "allocations:request"), canRequest);
    assert.equal(hasPermission(role, "finance:manage"), canApprove);
  }
});

test("managers can read budgets and request allocations without ledger access", () => {
  assert.equal(hasPermission("MANAGER", "budgets:read"), true);
  assert.equal(hasPermission("MANAGER", "allocations:request"), true);
  assert.equal(hasPermission("MANAGER", "finance:read"), false);
  assert.equal(hasPermission("MANAGER", "finance:manage"), false);
});

test("employees and viewers cannot request or approve allocations", () => {
  for (const role of ["EMPLOYEE", "VIEWER"]) {
    assert.equal(hasPermission(role, "allocations:request"), false);
    assert.equal(hasPermission(role, "finance:manage"), false);
  }
});

test("admin and manager can request but cannot approve allocations", () => {
  for (const role of ["ADMIN", "MANAGER"]) {
    assert.equal(hasPermission(role, "allocations:request"), true);
    assert.equal(hasPermission(role, "finance:manage"), false);
    assert.equal(hasPermission(role, "budgets:approve"), false);
  }
});
