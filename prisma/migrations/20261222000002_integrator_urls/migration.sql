-- Entegratör servis adresleri: e-Fatura test, e-İrsaliye canlı ve test adresi ayarlardan değiştirilebilir. Yalnız sütun ekler.
ALTER TABLE "EInvoiceSettings" ADD COLUMN IF NOT EXISTS "invoiceTestUrl" TEXT;
ALTER TABLE "EInvoiceSettings" ADD COLUMN IF NOT EXISTS "despatchUrl" TEXT;
ALTER TABLE "EInvoiceSettings" ADD COLUMN IF NOT EXISTS "despatchTestUrl" TEXT;
