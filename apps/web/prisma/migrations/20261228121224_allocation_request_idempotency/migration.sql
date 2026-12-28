/*
  Warnings:

  - A unique constraint covering the columns `[idempotencyKey]` on the table `FundAllocation` will be added. If there are existing duplicate values, this will fail.

*/
-- AlterTable
ALTER TABLE "FundAllocation" ADD COLUMN     "idempotencyKey" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "FundAllocation_idempotencyKey_key" ON "FundAllocation"("idempotencyKey");
