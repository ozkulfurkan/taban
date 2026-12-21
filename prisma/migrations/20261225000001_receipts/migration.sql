-- Makbuzlar: tahsilat, tediye ve çek iade makbuzu (numara DocumentCounter ile atlamasız)
-- Not: ALTER TYPE ... ADD VALUE transaction bloğu içinde çalışmaz; tek başına çalıştırın.
ALTER TYPE "CekDurum" ADD VALUE 'IADE';

CREATE TYPE "ReceiptType" AS ENUM ('TAHSILAT', 'TEDIYE', 'CEK_IADE');

CREATE TABLE "Receipt" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "type" "ReceiptType" NOT NULL,
    "no" TEXT NOT NULL,
    "date" TIMESTAMP(3) NOT NULL,
    "customerId" TEXT,
    "supplierId" TEXT,
    "party" JSONB NOT NULL,
    "issuer" JSONB NOT NULL,
    "lines" JSONB NOT NULL,
    "total" DOUBLE PRECISION NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'TRY',
    "paymentIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "cekIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "notes" TEXT,
    "createdById" TEXT,
    "createdByName" TEXT,
    "cancelledAt" TIMESTAMP(3),
    "cancelReason" TEXT,
    "cancelledByName" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Receipt_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "Receipt_companyId_type_no_key" ON "Receipt"("companyId", "type", "no");
CREATE INDEX "Receipt_companyId_date_idx" ON "Receipt"("companyId", "date");
CREATE INDEX "Receipt_customerId_idx" ON "Receipt"("customerId");
CREATE INDEX "Receipt_supplierId_idx" ON "Receipt"("supplierId");

ALTER TABLE "Receipt" ADD CONSTRAINT "Receipt_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Receipt" ADD CONSTRAINT "Receipt_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Receipt" ADD CONSTRAINT "Receipt_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "Supplier"("id") ON DELETE SET NULL ON UPDATE CASCADE;
