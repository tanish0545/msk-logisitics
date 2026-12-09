-- AlterTable: Safe non-destructive Party archiving columns
ALTER TABLE "Party" ADD COLUMN IF NOT EXISTS "isActive" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "Party" ADD COLUMN IF NOT EXISTS "archivedAt" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Party_isActive_idx" ON "Party"("isActive");
