import test from "node:test";
import assert from "node:assert/strict";

import {
  toMinorUnits,
  isBalancedJournal,
  availableBudgetMinor,
} from "../src/lib/financial-validation.ts";

test("converts monetary values to exact minor units", () => {
  assert.equal(toMinorUnits("150"), 15000);
  assert.equal(toMinorUnits("150.5"), 15050);
  assert.equal(toMinorUnits("0.09"), 9);
  assert.equal(toMinorUnits("12.34"), 1234);
});

test("rejects malformed or unsafe monetary values", () => {
  assert.equal(toMinorUnits("-1.00"), null);
  assert.equal(toMinorUnits("1.234"), null);
  assert.equal(toMinorUnits("1,000.00"), null);
  assert.equal(toMinorUnits("abc"), null);
});

test("accepts a balanced double-entry journal", () => {
  assert.equal(
    isBalancedJournal([
      { accountCode: "BUDGET_AVAILABLE", direction: "DEBIT", amountMinor: 15000 },
      { accountCode: "ALLOCATED_FUNDS", direction: "CREDIT", amountMinor: 15000 },
    ]),
    true,
  );
});

test("rejects unbalanced journals", () => {
  assert.equal(
    isBalancedJournal([
      { accountCode: "BUDGET_AVAILABLE", direction: "DEBIT", amountMinor: 15000 },
      { accountCode: "ALLOCATED_FUNDS", direction: "CREDIT", amountMinor: 14999 },
    ]),
    false,
  );
});

test("rejects one-sided, zero-value and invalid postings", () => {
  assert.equal(
    isBalancedJournal([
      { accountCode: "BUDGET_AVAILABLE", direction: "DEBIT", amountMinor: 100 },
    ]),
    false,
  );

  assert.equal(
    isBalancedJournal([
      { accountCode: "BUDGET_AVAILABLE", direction: "DEBIT", amountMinor: 0 },
      { accountCode: "ALLOCATED_FUNDS", direction: "CREDIT", amountMinor: 0 },
    ]),
    false,
  );
});

test("calculates remaining budget without floating-point arithmetic", () => {
  assert.equal(availableBudgetMinor(100000, 35000), 65000);
  assert.equal(availableBudgetMinor(100000, 100000), 0);
  assert.equal(availableBudgetMinor(100000, 120000), -20000);
});

test("reconciles balanced and unbalanced journals independently per currency", async () => {
  const { reconcileJournalPostings } = await import("../src/lib/financial-validation.ts");
  const results = reconcileJournalPostings([
    { journalId: "j1", currency: "USD", direction: "DEBIT", amount: "10.00" },
    { journalId: "j1", currency: "USD", direction: "CREDIT", amount: "10.00" },
    { journalId: "j2", currency: "NGN", direction: "DEBIT", amount: "15.00" },
    { journalId: "j2", currency: "NGN", direction: "CREDIT", amount: "14.99" },
  ]);
  assert.deepEqual(results.map((item) => item.balanced), [true, false]);
});

test("reconciliation rejects invalid amounts and malformed currencies", async () => {
  const { reconcileJournalPostings } = await import("../src/lib/financial-validation.ts");
  assert.throws(() => reconcileJournalPostings([
    { journalId: "j1", currency: "USD", direction: "DEBIT", amount: "1.001" },
  ]));
  assert.throws(() => reconcileJournalPostings([
    { journalId: "j1", currency: "US", direction: "DEBIT", amount: "1.00" },
  ]));
});
