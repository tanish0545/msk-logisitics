-- Safe additive migration: Optional Party/Exporter cross-module linking & Exporter archive lifecycle
-- Preserves all existing records, foreign keys, invoices, payments, and historical data.

-- 1. Exporter: optional partyId link + archive fields
ALTER TABLE "Exporter" ADD COLUMN IF NOT EXISTS "partyId" TEXT;
ALTER TABLE "Exporter" ADD COLUMN IF NOT EXISTS "isActive" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "Exporter" ADD COLUMN IF NOT EXISTS "archivedAt" TIMESTAMP(3);

CREATE INDEX IF NOT EXISTS "Exporter_partyId_idx" ON "Exporter"("partyId");
CREATE INDEX IF NOT EXISTS "Exporter_isActive_idx" ON "Exporter"("isActive");

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'Exporter_partyId_fkey') THEN
    ALTER TABLE "Exporter" ADD CONSTRAINT "Exporter_partyId_fkey"
      FOREIGN KEY ("partyId") REFERENCES "Party"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

-- 2. Job: make partyId optional (SET NULL on delete)
ALTER TABLE "Job" ALTER COLUMN "partyId" DROP NOT NULL;
ALTER TABLE "Job" DROP CONSTRAINT IF EXISTS "Job_partyId_fkey";
ALTER TABLE "Job" ADD CONSTRAINT "Job_partyId_fkey"
  FOREIGN KEY ("partyId") REFERENCES "Party"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- 3. Container: make partyId optional (SET NULL on delete)
ALTER TABLE "Container" ALTER COLUMN "partyId" DROP NOT NULL;
ALTER TABLE "Container" DROP CONSTRAINT IF EXISTS "Container_partyId_fkey";
ALTER TABLE "Container" ADD CONSTRAINT "Container_partyId_fkey"
  FOREIGN KEY ("partyId") REFERENCES "Party"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- 4. DataEntryRecord: add optional partyId link & partyName
ALTER TABLE "DataEntryRecord" ADD COLUMN IF NOT EXISTS "partyId" TEXT;
ALTER TABLE "DataEntryRecord" ADD COLUMN IF NOT EXISTS "partyName" TEXT;
CREATE INDEX IF NOT EXISTS "DataEntryRecord_partyId_idx" ON "DataEntryRecord"("partyId");

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'DataEntryRecord_partyId_fkey') THEN
    ALTER TABLE "DataEntryRecord" ADD CONSTRAINT "DataEntryRecord_partyId_fkey"
      FOREIGN KEY ("partyId") REFERENCES "Party"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

ALTER TABLE "DataEntryRecord" DROP CONSTRAINT IF EXISTS "DataEntryRecord_exporterId_fkey";
ALTER TABLE "DataEntryRecord" ADD CONSTRAINT "DataEntryRecord_exporterId_fkey"
  FOREIGN KEY ("exporterId") REFERENCES "Exporter"("id") ON DELETE SET NULL ON UPDATE CASCADE;
