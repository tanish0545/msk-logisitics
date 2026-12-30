-- Additive safe migration: configurable per-bill-type invoice numbering rules (JSON)
ALTER TABLE "CompanySettings"
  ADD COLUMN IF NOT EXISTS "invoiceNumberingConfig" TEXT;

-- Sanitize legacy malformed invoicePrefix (e.g. "MSK/HT1094/DEC26") back to clean root/code "MSK/HT"
-- Historical Invoice.invoiceNumber values are strictly preserved untouched.
UPDATE "CompanySettings"
SET "invoicePrefix" = 'MSK/HT'
WHERE "id" = 'default'
  AND ("invoicePrefix" ~ '[0-9]' OR "invoicePrefix" ~* '(JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC)[0-9]{2}');
