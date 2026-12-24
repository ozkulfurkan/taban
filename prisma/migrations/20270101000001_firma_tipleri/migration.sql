-- Firma tipleri: ayakkabı üreticisi, genel üretim, alım-satım / hizmet. Mevcut firmaların tipi değişmez.
ALTER TYPE "CompanyType" ADD VALUE IF NOT EXISTS 'SHOE_MANUFACTURER';
ALTER TYPE "CompanyType" ADD VALUE IF NOT EXISTS 'GENERAL_MANUFACTURER';
ALTER TYPE "CompanyType" ADD VALUE IF NOT EXISTS 'TRADE_SERVICE';

-- Reçete satırında hammaddenin kendi biriminde miktar (boş: gram hesabı)
ALTER TABLE "ProductPart" ADD COLUMN IF NOT EXISTS "quantity" DOUBLE PRECISION;

-- Bedenli ürün (boş: birim çift ise bedenli) ve stok takibi (hizmet kaleminde kapalı)
ALTER TABLE "Product" ADD COLUMN IF NOT EXISTS "sized" BOOLEAN,
  ADD COLUMN IF NOT EXISTS "trackStock" BOOLEAN NOT NULL DEFAULT true;
