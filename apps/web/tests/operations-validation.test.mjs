import test from "node:test";
import assert from "node:assert/strict";
import {
  isValidDateRange,
  canReviewTask,
} from "../src/lib/operations-validation.ts";

test("budget date range accepts missing boundaries", () => {
  assert.equal(isValidDateRange(null, null), true);
  assert.equal(isValidDateRange(new Date("2026-01-01"), null), true);
  assert.equal(isValidDateRange(null, new Date("2026-01-01")), true);
});

test("budget date range accepts ordered and equal dates", () => {
  assert.equal(isValidDateRange(new Date("2026-01-01"), new Date("2026-01-02")), true);
  assert.equal(isValidDateRange(new Date("2026-01-01"), new Date("2026-01-01")), true);
});

test("budget date range rejects reversed dates", () => {
  assert.equal(isValidDateRange(new Date("2026-01-03"), new Date("2026-01-02")), false);
});

test("submitted tasks allow supported manager decisions", () => {
  assert.equal(canReviewTask("SUBMITTED", "COMPLETED"), true);
  assert.equal(canReviewTask("SUBMITTED", "BLOCKED"), true);
  assert.equal(canReviewTask("SUBMITTED", "TODO"), true);
});

test("unsubmitted tasks cannot be reviewed", () => {
  assert.equal(canReviewTask("BLOCKED", "COMPLETED"), false);
  assert.equal(canReviewTask("IN_PROGRESS", "COMPLETED"), false);
  assert.equal(canReviewTask("TODO", "COMPLETED"), false);
});
