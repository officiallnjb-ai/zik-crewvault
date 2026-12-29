CREATE TYPE "ExpenseStatus" AS ENUM ('SUBMITTED', 'REVIEWED', 'APPROVED', 'REJECTED');

CREATE TABLE "Expense" (
  "id" TEXT NOT NULL,
  "organizationId" TEXT NOT NULL,
  "projectId" TEXT,
  "taskId" TEXT,
  "budgetId" TEXT,
  "submittedById" TEXT NOT NULL,
  "reviewedById" TEXT,
  "decidedById" TEXT,
  "amount" DECIMAL(18,2) NOT NULL,
  "currency" TEXT NOT NULL DEFAULT 'USD',
  "category" TEXT NOT NULL,
  "description" TEXT NOT NULL,
  "spentAt" TIMESTAMP(3) NOT NULL,
  "status" "ExpenseStatus" NOT NULL DEFAULT 'SUBMITTED',
  "reviewNote" TEXT,
  "decisionNote" TEXT,
  "reviewedAt" TIMESTAMP(3),
  "decidedAt" TIMESTAMP(3),
  "idempotencyKey" TEXT NOT NULL,
  "receiptStorageKey" TEXT,
  "receiptFileName" TEXT,
  "receiptMimeType" TEXT,
  "receiptSha256" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "Expense_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "Expense_organizationId_idempotencyKey_key"
  ON "Expense"("organizationId", "idempotencyKey");
CREATE UNIQUE INDEX "Expense_receiptStorageKey_key"
  ON "Expense"("receiptStorageKey");
CREATE INDEX "Expense_organizationId_status_createdAt_idx"
  ON "Expense"("organizationId", "status", "createdAt");
CREATE INDEX "Expense_organizationId_submittedById_createdAt_idx"
  ON "Expense"("organizationId", "submittedById", "createdAt");
CREATE INDEX "Expense_projectId_idx" ON "Expense"("projectId");
CREATE INDEX "Expense_taskId_idx" ON "Expense"("taskId");
CREATE INDEX "Expense_budgetId_idx" ON "Expense"("budgetId");
