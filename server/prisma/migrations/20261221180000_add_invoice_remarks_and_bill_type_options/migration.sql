-- Additive, backward-compatible migration for Invoice.remarks and persistent BillTypeOption master
ALTER TABLE "Invoice" ADD COLUMN IF NOT EXISTS "remarks" TEXT;

CREATE TABLE IF NOT EXISTS "BillTypeOption" (
  "id" TEXT NOT NULL,
  "label" TEXT NOT NULL,
  "normalizedKey" TEXT NOT NULL,
  "isDefault" BOOLEAN NOT NULL DEFAULT false,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "createdBy" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "BillTypeOption_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "BillTypeOption_normalizedKey_key" ON "BillTypeOption"("normalizedKey");

INSERT INTO "BillTypeOption" ("id", "label", "normalizedKey", "isDefault", "isActive", "createdAt", "updatedAt")
VALUES
  ('bt-default-docks-stuff', 'Docks stuff', 'docks stuff', true, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('bt-default-buffer', 'Buffer', 'buffer', true, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('bt-default-on-wheel', 'On wheel', 'on wheel', true, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
ON CONFLICT ("normalizedKey") DO NOTHING;
