-- Posta kodu: e-İrsaliye teslimat adresinde (cbc:PostalZone) GİB şematronu zorunlu tutar. Yalnız sütun ekler.
ALTER TABLE "Customer" ADD COLUMN IF NOT EXISTS "postalCode" TEXT;
ALTER TABLE "Company" ADD COLUMN IF NOT EXISTS "postalCode" TEXT;
