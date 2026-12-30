-- Safe, idempotent ChargeMaster deduplication & canonical UPPERCASE standardization.
-- Historical InvoiceItem.description, hsnSacCode, unit, and rate are strictly preserved untouched.
-- Only foreign-key chargeMasterId links on merged duplicate pairs are re-pointed to canonical H&T rows.

DO $$
DECLARE
  ht_fum_id TEXT;
  dup_fum_id TEXT;
  ht_haz_id TEXT;
  dup_haz_id TEXT;
  ht_ply_id TEXT;
  dup_ply_id TEXT;
BEGIN
  SELECT "id" INTO ht_fum_id FROM "ChargeMaster" WHERE "code" = 'HT-07' LIMIT 1;
  SELECT "id" INTO dup_fum_id FROM "ChargeMaster" WHERE "code" = 'CHG-FUM-06' LIMIT 1;
  IF ht_fum_id IS NOT NULL AND dup_fum_id IS NOT NULL THEN
    UPDATE "InvoiceItem" SET "chargeMasterId" = ht_fum_id WHERE "chargeMasterId" = dup_fum_id;
    DELETE FROM "ChargeMaster" WHERE "id" = dup_fum_id;
  END IF;

  SELECT "id" INTO ht_haz_id FROM "ChargeMaster" WHERE "code" = 'HT-04' LIMIT 1;
  SELECT "id" INTO dup_haz_id FROM "ChargeMaster" WHERE "code" = 'CHG-HAZ-04' LIMIT 1;
  IF ht_haz_id IS NOT NULL AND dup_haz_id IS NOT NULL THEN
    UPDATE "InvoiceItem" SET "chargeMasterId" = ht_haz_id WHERE "chargeMasterId" = dup_haz_id;
    DELETE FROM "ChargeMaster" WHERE "id" = dup_haz_id;
  END IF;

  SELECT "id" INTO ht_ply_id FROM "ChargeMaster" WHERE "code" = 'HT-05' LIMIT 1;
  SELECT "id" INTO dup_ply_id FROM "ChargeMaster" WHERE "code" = 'CHG-PLY-05' LIMIT 1;
  IF ht_ply_id IS NOT NULL AND dup_ply_id IS NOT NULL THEN
    UPDATE "InvoiceItem" SET "chargeMasterId" = ht_ply_id WHERE "chargeMasterId" = dup_ply_id;
    DELETE FROM "ChargeMaster" WHERE "id" = dup_ply_id;
  END IF;
END $$;

-- Standardize all ChargeMaster names to trimmed, single-spaced UPPERCASE and normalize unit codes
UPDATE "ChargeMaster"
SET
  "name" = UPPER(REGEXP_REPLACE(TRIM("name"), '\s+', ' ', 'g')),
  "hsnSacCode" = TRIM("hsnSacCode"),
  "unit" = UPPER(REGEXP_REPLACE(TRIM("unit"), '\s+', '_', 'g')),
  "updatedAt" = NOW()
WHERE
  "name" <> UPPER(REGEXP_REPLACE(TRIM("name"), '\s+', ' ', 'g'))
  OR "hsnSacCode" <> TRIM("hsnSacCode")
  OR "unit" <> UPPER(REGEXP_REPLACE(TRIM("unit"), '\s+', '_', 'g'));
