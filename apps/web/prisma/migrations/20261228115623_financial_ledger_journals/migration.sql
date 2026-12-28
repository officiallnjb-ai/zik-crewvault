/*
  Warnings:

  - Added the required column `accountCode` to the `FinancialLedgerEntry` table without a default value. This is not possible if the table is not empty.
  - Added the required column `journalId` to the `FinancialLedgerEntry` table without a default value. This is not possible if the table is not empty.

*/
-- AlterTable
ALTER TABLE "FinancialLedgerEntry" ADD COLUMN     "accountCode" TEXT NOT NULL,
ADD COLUMN     "journalId" TEXT NOT NULL;

-- CreateTable
CREATE TABLE "FinancialLedgerJournal" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "reference" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FinancialLedgerJournal_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "FinancialLedgerJournal_idempotencyKey_key" ON "FinancialLedgerJournal"("idempotencyKey");

-- CreateIndex
CREATE INDEX "FinancialLedgerJournal_organizationId_createdAt_idx" ON "FinancialLedgerJournal"("organizationId", "createdAt");

-- CreateIndex
CREATE INDEX "FinancialLedgerEntry_journalId_idx" ON "FinancialLedgerEntry"("journalId");

-- AddForeignKey
ALTER TABLE "FinancialLedgerEntry" ADD CONSTRAINT "FinancialLedgerEntry_journalId_fkey" FOREIGN KEY ("journalId") REFERENCES "FinancialLedgerJournal"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinancialLedgerJournal" ADD CONSTRAINT "FinancialLedgerJournal_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
