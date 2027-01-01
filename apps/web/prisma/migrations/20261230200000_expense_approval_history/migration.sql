CREATE TABLE "ExpenseApprovalEvent" (
  "id" TEXT NOT NULL,
  "expenseId" TEXT NOT NULL,
  "organizationId" TEXT NOT NULL,
  "actorMembershipId" TEXT NOT NULL,
  "actorRole" "MemberRole" NOT NULL,
  "action" TEXT NOT NULL,
  "previousStatus" "ExpenseStatus",
  "newStatus" "ExpenseStatus" NOT NULL,
  "note" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ExpenseApprovalEvent_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "ExpenseApprovalEvent_organizationId_expenseId_createdAt_idx"
  ON "ExpenseApprovalEvent"("organizationId", "expenseId", "createdAt");
CREATE INDEX "ExpenseApprovalEvent_actorMembershipId_createdAt_idx"
  ON "ExpenseApprovalEvent"("actorMembershipId", "createdAt");

ALTER TABLE "ExpenseApprovalEvent" ADD CONSTRAINT "ExpenseApprovalEvent_expenseId_fkey"
  FOREIGN KEY ("expenseId") REFERENCES "Expense"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ExpenseApprovalEvent" ADD CONSTRAINT "ExpenseApprovalEvent_organizationId_fkey"
  FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ExpenseApprovalEvent" ADD CONSTRAINT "ExpenseApprovalEvent_actorMembershipId_fkey"
  FOREIGN KEY ("actorMembershipId") REFERENCES "Membership"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
