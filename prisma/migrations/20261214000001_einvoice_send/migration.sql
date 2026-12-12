-- e-Fatura PR-2: satıştan gönderim
ALTER TABLE "EDocument" ADD COLUMN "refDocumentNo" TEXT;
ALTER TABLE "EDocument" ADD COLUMN "refDate" TIMESTAMP(3);
ALTER TABLE "EInvoiceSettings" ADD COLUMN "autoSend" BOOLEAN NOT NULL DEFAULT false;
