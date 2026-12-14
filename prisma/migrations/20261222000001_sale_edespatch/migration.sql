-- G-37: satıştan e-İrsaliye (fiş satıştan açılır) ve irsaliyesiz e-Fatura uyarısı. Yalnız sütun ekler.
ALTER TABLE "Dispatch" ADD COLUMN IF NOT EXISTS "fromInvoice" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "EInvoiceSettings" ADD COLUMN IF NOT EXISTS "warnNoDespatch" BOOLEAN NOT NULL DEFAULT true;
