-- Çek: asıl sahibi, faturalı tahsilat ve makbuz takibi
ALTER TABLE "Cek" ADD COLUMN "cekSahibi" TEXT;
ALTER TABLE "Cek" ADD COLUMN "faturali" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Cek" ADD COLUMN "makbuzKesildi" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Cek" ADD COLUMN "makbuzAt" TIMESTAMP(3);
CREATE INDEX "Cek_companyId_faturali_makbuzKesildi_idx" ON "Cek"("companyId", "faturali", "makbuzKesildi");
