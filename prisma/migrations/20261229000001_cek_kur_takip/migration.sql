-- Kur takipli çek: işaret, döviz ve alındığı günkü kur
ALTER TABLE "Cek" ADD COLUMN "kurTakip" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "kurDoviz" TEXT,
  ADD COLUMN "kurAlisKuru" DOUBLE PRECISION;

CREATE INDEX "Cek_companyId_kurTakip_idx" ON "Cek"("companyId", "kurTakip");
