
import test from "node:test";
import assert from "node:assert/strict";
import { hasPermission } from "../src/lib/permissions.ts";

test("employees can submit and read expenses but cannot review or decide", () => {
  assert.equal(hasPermission("EMPLOYEE", "expenses:submit"), true);
  assert.equal(hasPermission("EMPLOYEE", "expenses:read"), true);
  assert.equal(hasPermission("EMPLOYEE", "expenses:review"), false);
  assert.equal(hasPermission("EMPLOYEE", "finance:manage"), false);
});

test("managers and admins can review but cannot financially decide", () => {
  for (const role of ["ADMIN", "MANAGER"]) {
    assert.equal(hasPermission(role, "expenses:review"), true);
    assert.equal(hasPermission(role, "finance:manage"), false);
  }
});

test("only owner and finance have financial decision permission", () => {
  for (const role of ["OWNER", "FINANCE"]) {
    assert.equal(hasPermission(role, "finance:manage"), true);
  }
  for (const role of ["ADMIN", "MANAGER", "EMPLOYEE", "VIEWER"]) {
    assert.equal(hasPermission(role, "finance:manage"), false);
  }
});

test("viewer has read-only expense access", () => {
  assert.equal(hasPermission("VIEWER", "expenses:read"), true);
  assert.equal(hasPermission("VIEWER", "expenses:submit"), false);
  assert.equal(hasPermission("VIEWER", "expenses:review"), false);
});
