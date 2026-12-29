import test from "node:test";
import assert from "node:assert/strict";
import { canCloseBudget } from "../src/lib/operations-validation.ts";

test("an active budget can close when no allocation requests are pending", () => {
  assert.equal(canCloseBudget(0), true);
});

test("a budget cannot close while allocation requests are pending", () => {
  assert.equal(canCloseBudget(1), false);
  assert.equal(canCloseBudget(5), false);
});

test("invalid pending allocation counts fail closed", () => {
  for (const count of [-1, 0.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
    assert.equal(canCloseBudget(count), false);
  }
});
