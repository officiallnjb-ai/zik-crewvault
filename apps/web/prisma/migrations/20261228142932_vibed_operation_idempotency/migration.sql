/*
  Warnings:

  - A unique constraint covering the columns `[organizationId,idempotencyKey]` on the table `Card` will be added. If there are existing duplicate values, this will fail.
  - A unique constraint covering the columns `[organizationId,idempotencyKey]` on the table `TopUp` will be added. If there are existing duplicate values, this will fail.

*/
-- AlterTable
ALTER TABLE "Card" ADD COLUMN     "idempotencyKey" TEXT;

-- AlterTable
ALTER TABLE "TopUp" ADD COLUMN     "idempotencyKey" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "Card_organizationId_idempotencyKey_key" ON "Card"("organizationId", "idempotencyKey");

-- CreateIndex
CREATE UNIQUE INDEX "TopUp_organizationId_idempotencyKey_key" ON "TopUp"("organizationId", "idempotencyKey");
