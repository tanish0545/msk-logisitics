-- AlterTable: Safe additive reversal and test-record audit columns on Payment
ALTER TABLE "Payment" ADD COLUMN IF NOT EXISTS "status" TEXT NOT NULL DEFAULT 'POSTED';
ALTER TABLE "Payment" ADD COLUMN IF NOT EXISTS "reversedAt" TIMESTAMP(3);
ALTER TABLE "Payment" ADD COLUMN IF NOT EXISTS "reversedBy" TEXT;
ALTER TABLE "Payment" ADD COLUMN IF NOT EXISTS "reversalReason" TEXT;
ALTER TABLE "Payment" ADD COLUMN IF NOT EXISTS "isTestRecord" BOOLEAN NOT NULL DEFAULT false;

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Payment_status_idx" ON "Payment"("status");
