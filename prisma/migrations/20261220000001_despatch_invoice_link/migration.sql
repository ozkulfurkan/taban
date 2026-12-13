-- Gelen e-irsaliye ↔ e-fatura bağı ve irsaliyeyle mal kabul (G-34). Yalnız ekleme; veri silinmez.
ALTER TABLE "IncomingDocument" ADD COLUMN IF NOT EXISTS "invoiceDocId" TEXT;
ALTER TABLE "IncomingDocument" ADD COLUMN IF NOT EXISTS "stockAppliedAt" TIMESTAMP(3);
ALTER TABLE "Purchase" ADD COLUMN IF NOT EXISTS "stockViaDespatch" BOOLEAN NOT NULL DEFAULT false;

DO $$ BEGIN
  ALTER TABLE "IncomingDocument" ADD CONSTRAINT "IncomingDocument_invoiceDocId_fkey"
    FOREIGN KEY ("invoiceDocId") REFERENCES "IncomingDocument"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE INDEX IF NOT EXISTS "IncomingDocument_invoiceDocId_idx" ON "IncomingDocument"("invoiceDocId");
CREATE INDEX IF NOT EXISTS "IncomingDocument_companyId_kind_senderTaxId_idx" ON "IncomingDocument"("companyId", "kind", "senderTaxId");
