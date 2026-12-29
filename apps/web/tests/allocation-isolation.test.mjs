import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const route = readFileSync(
  new URL("../src/app/api/allocations/route.ts", import.meta.url),
  "utf8",
);

test("allocation transactions use serializable isolation", () => {
  assert.match(route, /isolationLevel:\s*["']Serializable["']/);
});

test("allocation approval retains remaining-budget validation", () => {
  assert.match(route, /availableBudgetMinor/);
  assert.match(route, /BUDGET_AVAILABLE/);
});

test("allocation approval retains idempotency protection", () => {
  assert.match(route, /Idempotency-Key/);
  assert.match(route, /idempotency/i);
});
