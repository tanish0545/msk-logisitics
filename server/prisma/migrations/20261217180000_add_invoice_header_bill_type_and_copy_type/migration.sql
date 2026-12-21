-- Additive, backward-compatible columns for Export Tax Invoice customizable Bill Type & Copy Type
ALTER TABLE "Invoice" ADD COLUMN IF NOT EXISTS "headerBillType" TEXT;
ALTER TABLE "Invoice" ADD COLUMN IF NOT EXISTS "copyType" TEXT;
