-- Üretim girişi: hammadde satışta mı üretimde mi düşer (mevcut firmalar: satışta, bugünkü gibi)
ALTER TABLE "Company" ADD COLUMN IF NOT EXISTS "materialDeduction" TEXT NOT NULL DEFAULT 'SALE';
ALTER TABLE "ProductStockAdjustment" ADD COLUMN IF NOT EXISTS "sizes" JSONB,
  ADD COLUMN IF NOT EXISTS "materials" JSONB;

-- Fason: ondalık miktar ve seçilen hammaddeler (tam sayılar aynen korunur)
ALTER TABLE "SubcontractorOrder" ALTER COLUMN "totalPairs" SET DATA TYPE DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS "partMaterials" JSONB;
ALTER TABLE "ProductionUpdate" ALTER COLUMN "completedPairs" SET DATA TYPE DOUBLE PRECISION;

-- Birim çevrimi (1 koli = 12 adet) ve alışta beden dağılımı
ALTER TABLE "Product" ADD COLUMN IF NOT EXISTS "packUnit" TEXT,
  ADD COLUMN IF NOT EXISTS "packSize" DOUBLE PRECISION;
ALTER TABLE "InvoiceItem" ADD COLUMN IF NOT EXISTS "entered" JSONB;
ALTER TABLE "PurchaseMaterial" ADD COLUMN IF NOT EXISTS "sizes" JSONB,
  ADD COLUMN IF NOT EXISTS "entered" JSONB;

-- Tekrarlayan satış
CREATE TABLE IF NOT EXISTS "RecurringSale" (
  "id" TEXT NOT NULL,
  "companyId" TEXT NOT NULL,
  "customerId" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "items" JSONB NOT NULL,
  "currency" TEXT NOT NULL,
  "vatRate" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "notes" TEXT,
  "everyMonths" INTEGER NOT NULL DEFAULT 1,
  "dayOfMonth" INTEGER NOT NULL,
  "nextDate" TIMESTAMP(3) NOT NULL,
  "endDate" TIMESTAMP(3),
  "autoCreate" BOOLEAN NOT NULL DEFAULT false,
  "active" BOOLEAN NOT NULL DEFAULT true,
  "lastInvoiceId" TEXT,
  "lastRunAt" TIMESTAMP(3),
  "lastError" TEXT,
  "createdById" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "RecurringSale_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "RecurringSale_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "RecurringSale_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "RecurringSale_companyId_nextDate_idx" ON "RecurringSale"("companyId", "nextDate");
CREATE INDEX IF NOT EXISTS "RecurringSale_customerId_idx" ON "RecurringSale"("customerId");
