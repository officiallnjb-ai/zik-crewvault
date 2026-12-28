import test from "node:test";
import assert from "node:assert/strict";

import {
  parseProviderAmount,
  mapTransactionStatus,
  canAdvanceTransactionStatus,
  resolveTopUpStatus,
  canUseUniquePendingTopUpFallback,
} from "../src/lib/vibed-webhooks.ts";

test("provider amounts become exact positive two-decimal values", () => {
  assert.equal(parseProviderAmount(-12.5), "12.50");
  assert.equal(parseProviderAmount("9.00"), "9.00");
  assert.equal(parseProviderAmount(0.09), "0.09");
  assert.equal(parseProviderAmount(0), null);
  assert.equal(parseProviderAmount("invalid"), null);
  assert.equal(parseProviderAmount("1.234"), null);
});

test("provider transaction statuses map to supported local statuses", () => {
  assert.equal(mapTransactionStatus("success"), "COMPLETED");
  assert.equal(mapTransactionStatus("approved"), "COMPLETED");
  assert.equal(mapTransactionStatus("declined"), "DECLINED");
  assert.equal(mapTransactionStatus("processing"), "PENDING");
  assert.equal(mapTransactionStatus("success", undefined, "refund"), "REFUNDED");
  assert.equal(mapTransactionStatus("success", undefined, "reversal"), "REVERSED");
  assert.equal(mapTransactionStatus("unknown"), null);
});

test("completed transactions can only advance to refund or reversal", () => {
  assert.equal(canAdvanceTransactionStatus("PENDING", "COMPLETED"), true);
  assert.equal(canAdvanceTransactionStatus("PENDING", "DECLINED"), true);
  assert.equal(canAdvanceTransactionStatus("COMPLETED", "REFUNDED"), true);
  assert.equal(canAdvanceTransactionStatus("COMPLETED", "REVERSED"), true);
  assert.equal(canAdvanceTransactionStatus("COMPLETED", "PENDING"), false);
  assert.equal(canAdvanceTransactionStatus("COMPLETED", "DECLINED"), false);
  assert.equal(canAdvanceTransactionStatus("REFUNDED", "COMPLETED"), false);
  assert.equal(canAdvanceTransactionStatus("REVERSED", "COMPLETED"), false);
  assert.equal(canAdvanceTransactionStatus("DECLINED", "COMPLETED"), false);
});

test("top-up terminal statuses cannot be overwritten by late webhooks", () => {
  assert.equal(resolveTopUpStatus("PENDING", "COMPLETED"), "COMPLETED");
  assert.equal(resolveTopUpStatus("PENDING", "FAILED"), "FAILED");
  assert.equal(resolveTopUpStatus("COMPLETED", "FAILED"), "COMPLETED");
  assert.equal(resolveTopUpStatus("FAILED", "COMPLETED"), "FAILED");
  assert.equal(resolveTopUpStatus("REVERSED", "COMPLETED"), "REVERSED");
});

test("reference-free top-up events only match one pending top-up", () => {
  assert.equal(canUseUniquePendingTopUpFallback(null, 1), true);
  assert.equal(canUseUniquePendingTopUpFallback(null, 0), false);
  assert.equal(canUseUniquePendingTopUpFallback(null, 2), false);
  assert.equal(canUseUniquePendingTopUpFallback("provider-ref", 1), false);
});
