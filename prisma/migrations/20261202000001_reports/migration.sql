-- Raporlar (G-16): günlük TCMB kurları, kayıtlı rapor filtreleri, kalemlerde birim kopyası ve rapor indeksleri.
-- Tekrar çalıştırılması güvenlidir.

-- 1) Satış ve alış kalemlerinde birim (satış/alış anındaki birim; ürün sonradan değişse de rapor bozulmaz)
ALTER TABLE "InvoiceItem" ADD COLUMN IF NOT EXISTS "unit" TEXT;
ALTER TABLE "PurchaseMaterial" ADD COLUMN IF NOT EXISTS "unit" TEXT;

-- Mevcut kayıtlar: satış kalemi ürünün birimi; alış kalemi hammaddeyse kg, ürünse ürünün birimi
UPDATE "InvoiceItem" ii SET "unit" = p."unit"
  FROM "Product" p WHERE ii."productId" = p."id" AND ii."unit" IS NULL;
UPDATE "PurchaseMaterial" pm SET "unit" = 'kg'
  WHERE pm."materialId" IS NOT NULL AND pm."unit" IS NULL;
UPDATE "PurchaseMaterial" pm SET "unit" = p."unit"
  FROM "Product" p WHERE pm."productId" = p."id" AND pm."materialId" IS NULL AND pm."unit" IS NULL;

-- 2) Günlük TCMB döviz satış kuru (1 birim döviz kaç TL)
CREATE TABLE IF NOT EXISTS "ExchangeRate" (
    "currency" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "rate" DOUBLE PRECISION NOT NULL,
    "source" TEXT NOT NULL DEFAULT 'TCMB',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ExchangeRate_pkey" PRIMARY KEY ("currency","date")
);

-- 3) Kayıtlı rapor filtreleri (favori rapor)
CREATE TABLE IF NOT EXISTS "SavedReport" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "params" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "SavedReport_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "SavedReport_companyId_userId_kind_idx" ON "SavedReport"("companyId", "userId", "kind");
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'SavedReport_companyId_fkey') THEN
    ALTER TABLE "SavedReport" ADD CONSTRAINT "SavedReport_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'SavedReport_userId_fkey') THEN
    ALTER TABLE "SavedReport" ADD CONSTRAINT "SavedReport_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

-- 4) Rapor sorguları: firma + durum + tarih
CREATE INDEX IF NOT EXISTS "Invoice_companyId_status_date_idx" ON "Invoice"("companyId", "status", "date");
CREATE INDEX IF NOT EXISTS "Purchase_companyId_status_date_idx" ON "Purchase"("companyId", "status", "date");
