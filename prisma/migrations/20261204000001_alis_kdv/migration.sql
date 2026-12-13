-- Test raporu H-7: alışta KDV oranı (total KDV dahil). Eski alışlar KDV'siz (0) kalır.
ALTER TABLE "Purchase" ADD COLUMN IF NOT EXISTS "vatRate" DOUBLE PRECISION NOT NULL DEFAULT 0;
