import test from "node:test";
import assert from "node:assert/strict";
import { resolveExpenseTransition } from "../src/lib/expense-approval-history.ts";

test("expense submission can only advance to operational review", () => {
  assert.deepEqual(resolveExpenseTransition("SUBMITTED", "review"), {
    previousStatus: "SUBMITTED", newStatus: "REVIEWED", eventAction: "REVIEWED",
  });
  assert.equal(resolveExpenseTransition("SUBMITTED", "approve"), null);
  assert.equal(resolveExpenseTransition("SUBMITTED", "reject"), null);
});

test("reviewed expenses can be approved or rejected, but terminal states cannot change", () => {
  assert.equal(resolveExpenseTransition("REVIEWED", "review"), null);
  assert.equal(resolveExpenseTransition("REVIEWED", "approve")?.newStatus, "APPROVED");
  assert.equal(resolveExpenseTransition("REVIEWED", "reject")?.newStatus, "REJECTED");
  for (const status of ["APPROVED", "REJECTED"]) {
    assert.equal(resolveExpenseTransition(status, "review"), null);
    assert.equal(resolveExpenseTransition(status, "approve"), null);
    assert.equal(resolveExpenseTransition(status, "reject"), null);
  }
});
