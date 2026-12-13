-- AlterTable: Add H&T Container Details columns to InvoiceContainer
ALTER TABLE "InvoiceContainer"
  ADD COLUMN IF NOT EXISTS "srNo" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS "cargoType" TEXT,
  ADD COLUMN IF NOT EXISTS "packages" TEXT,
  ADD COLUMN IF NOT EXISTS "grossWeight" TEXT,
  ADD COLUMN IF NOT EXISTS "movementDate" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "bookingRef" TEXT;

-- CreateTable: Normalized Shipping Bill Details rows linked to Invoice
CREATE TABLE IF NOT EXISTS "InvoiceShippingBill" (
  "id" TEXT NOT NULL,
  "invoiceId" TEXT NOT NULL,
  "srNo" INTEGER NOT NULL DEFAULT 1,
  "sbNumber" TEXT NOT NULL,
  "sbDate" TIMESTAMP(3),
  "packages" TEXT,
  "cartingWeight" TEXT,
  "area" TEXT,
  "cartingDate" TIMESTAMP(3),
  "stuffingDate" TIMESTAMP(3),
  "cargoDescription" TEXT,
  "storageDays" INTEGER NOT NULL DEFAULT 0,
  "vehicleNumber" TEXT,
  "amount" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "InvoiceShippingBill_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX IF NOT EXISTS "InvoiceShippingBill_invoiceId_idx" ON "InvoiceShippingBill"("invoiceId");
CREATE INDEX IF NOT EXISTS "InvoiceShippingBill_sbNumber_idx" ON "InvoiceShippingBill"("sbNumber");

-- AddForeignKey (idempotent check)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'InvoiceShippingBill_invoiceId_fkey'
  ) THEN
    ALTER TABLE "InvoiceShippingBill"
      ADD CONSTRAINT "InvoiceShippingBill_invoiceId_fkey"
      FOREIGN KEY ("invoiceId") REFERENCES "Invoice"("id")
      ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
