
import test from "node:test";
import assert from "node:assert/strict";
import {
  parseExpenseAmount,
  validExpenseText,
  sanitizeReceiptName,
} from "../src/lib/expense-validation.ts";

test("expense amount accepts positive values with at most two decimals", () => {
  assert.equal(parseExpenseAmount("12"), "12.00");
  assert.equal(parseExpenseAmount("12.5"), "12.50");
  assert.equal(parseExpenseAmount("12.55"), "12.55");
});

test("expense amount rejects invalid, negative, zero and excessive precision", () => {
  for (const value of ["0", "-1", "1.234", "1e4", "abc", "", "NaN"]) {
    assert.equal(parseExpenseAmount(value), null);
  }
});

test("expense text enforces bounds", () => {
  assert.equal(validExpenseText("Transport", 2, 60), true);
  assert.equal(validExpenseText(" ", 2, 60), false);
  assert.equal(validExpenseText("x", 2, 60), false);
});

test("receipt filename is sanitized", () => {
  assert.equal(sanitizeReceiptName("../../receipt.pdf").includes("/"), false);
  assert.equal(sanitizeReceiptName("receipt.pdf"), "receipt.pdf");
});
