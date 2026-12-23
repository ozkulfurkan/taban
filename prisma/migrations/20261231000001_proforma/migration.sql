-- Proforma fatura: bakiyeye, stoğa ve raporlara girmeyen ayrı tablo. Yalnız yeni tablo ekler, mevcut veriye dokunmaz.
CREATE TABLE "Proforma" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "no" TEXT NOT NULL,
    "date" TIMESTAMP(3) NOT NULL,
    "validUntil" TIMESTAMP(3),
    "currency" TEXT NOT NULL DEFAULT 'TRY',
    "items" JSONB NOT NULL,
    "subtotal" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "vatRate" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "vatAmount" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "total" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "language" TEXT NOT NULL DEFAULT 'tr',
    "paymentTerms" TEXT,
    "deliveryTerms" TEXT,
    "notes" TEXT,
    "invoiceId" TEXT,
    "createdById" TEXT,
    "createdByName" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "Proforma_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "Proforma_invoiceId_key" ON "Proforma"("invoiceId");
CREATE UNIQUE INDEX "Proforma_companyId_no_key" ON "Proforma"("companyId", "no");
CREATE INDEX "Proforma_companyId_date_idx" ON "Proforma"("companyId", "date");
CREATE INDEX "Proforma_customerId_idx" ON "Proforma"("customerId");

ALTER TABLE "Proforma" ADD CONSTRAINT "Proforma_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Proforma" ADD CONSTRAINT "Proforma_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Proforma" ADD CONSTRAINT "Proforma_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "Invoice"("id") ON DELETE SET NULL ON UPDATE CASCADE;
