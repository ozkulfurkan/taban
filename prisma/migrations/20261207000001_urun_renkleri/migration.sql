-- G-27 A-1: ürün kartında hazır renkler (siparişte tek dokunuşla seçilir)
ALTER TABLE "Product" ADD COLUMN IF NOT EXISTS "colors" TEXT[] DEFAULT ARRAY[]::TEXT[];
-- Eski tek renk alanı dolu olanlar listeye taşınır
UPDATE "Product" SET "colors" = ARRAY["renk"] WHERE "renk" IS NOT NULL AND btrim("renk") <> '' AND cardinality("colors") = 0;
