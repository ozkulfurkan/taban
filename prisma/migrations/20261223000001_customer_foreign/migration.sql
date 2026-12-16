-- Yurt dışı müşteri
ALTER TABLE "Customer" ADD COLUMN "isForeign" BOOLEAN NOT NULL DEFAULT false;
