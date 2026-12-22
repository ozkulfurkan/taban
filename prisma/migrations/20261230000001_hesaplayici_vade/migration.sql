-- Hammaddeci maliyet hesaplayıcısı: aylık vade farkı (%) ve vade (ay)
ALTER TABLE "MaterialCalculation" ADD COLUMN "vadeOrani" DOUBLE PRECISION NOT NULL DEFAULT 0,
  ADD COLUMN "vadeAy" INTEGER NOT NULL DEFAULT 0;
