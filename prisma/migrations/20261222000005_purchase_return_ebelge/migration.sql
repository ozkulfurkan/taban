-- Tedarikçiye iade e-belgesi: tedarikçi adres ve mükellef bilgileri, iade e-belgelerinin alışa bağı, iade e-İrsaliyesi taşıma bilgileri
ALTER TABLE "Supplier" ADD COLUMN "taxOffice" TEXT;
ALTER TABLE "Supplier" ADD COLUMN "city" TEXT;
ALTER TABLE "Supplier" ADD COLUMN "district" TEXT;
ALTER TABLE "Supplier" ADD COLUMN "postalCode" TEXT;
ALTER TABLE "Supplier" ADD COLUMN "einvoiceUser" BOOLEAN;
ALTER TABLE "Supplier" ADD COLUMN "einvoiceAlias" TEXT;
ALTER TABLE "Supplier" ADD COLUMN "einvoiceCheckedAt" TIMESTAMP(3);

ALTER TABLE "Purchase" ADD COLUMN "despatchInfo" JSONB;

ALTER TABLE "EDocument" ADD COLUMN "purchaseId" TEXT;
ALTER TABLE "EDocument" ADD COLUMN "purchaseDespatchId" TEXT;
CREATE UNIQUE INDEX "EDocument_purchaseId_key" ON "EDocument"("purchaseId");
CREATE UNIQUE INDEX "EDocument_purchaseDespatchId_key" ON "EDocument"("purchaseDespatchId");
ALTER TABLE "EDocument" ADD CONSTRAINT "EDocument_purchaseId_fkey" FOREIGN KEY ("purchaseId") REFERENCES "Purchase"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "EDocument" ADD CONSTRAINT "EDocument_purchaseDespatchId_fkey" FOREIGN KEY ("purchaseDespatchId") REFERENCES "Purchase"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
