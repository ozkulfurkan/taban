-- G-36: e-belge numaralarında elle girilen son sıra (ön ek → sıra). Yalnız sütun ekler.
ALTER TABLE "EInvoiceSettings" ADD COLUMN IF NOT EXISTS "lastDocNos" JSONB NOT NULL DEFAULT '{}';
