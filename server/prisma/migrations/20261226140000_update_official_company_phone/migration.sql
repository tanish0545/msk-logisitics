-- Update default official company phone number for MSK Logistic Solution
-- Safe targeted additive migration: updates only CompanySettings default column & default record.
-- Does NOT modify customer/party/exporter phone numbers, WhatsApp config, or any invoice/financial records.

ALTER TABLE "CompanySettings" ALTER COLUMN "phone" SET DEFAULT '8425070994';

UPDATE "CompanySettings"
SET "phone" = '8425070994'
WHERE "id" = 'default';
