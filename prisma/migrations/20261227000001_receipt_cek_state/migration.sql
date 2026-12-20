-- Çek iade makbuzu iptalinde çeklerin iade öncesi haline dönmesi için
ALTER TABLE "Receipt" ADD COLUMN "cekState" JSONB;
