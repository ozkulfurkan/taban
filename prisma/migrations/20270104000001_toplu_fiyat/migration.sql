-- G-86: toplu fiyat değişikliği geçmişi (geri alma için eski ve yeni fiyat). Yalnız yeni tablo; mevcut veri değişmez.
CREATE TABLE IF NOT EXISTS "PriceChange" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "userId" TEXT,
    "userName" TEXT,
    "summary" TEXT NOT NULL,
    "revertedAt" TIMESTAMP(3),
    "revertedByName" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PriceChange_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "PriceChangeItem" (
    "id" TEXT NOT NULL,
    "changeId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "targetId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "customerName" TEXT,
    "currency" TEXT NOT NULL,
    "oldPrice" DOUBLE PRECISION NOT NULL,
    "newPrice" DOUBLE PRECISION NOT NULL,
    "reverted" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "PriceChangeItem_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "PriceChange_companyId_createdAt_idx" ON "PriceChange"("companyId", "createdAt");

CREATE INDEX IF NOT EXISTS "PriceChangeItem_changeId_idx" ON "PriceChangeItem"("changeId");

ALTER TABLE "PriceChange" DROP CONSTRAINT IF EXISTS "PriceChange_companyId_fkey";
ALTER TABLE "PriceChange" ADD CONSTRAINT "PriceChange_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "PriceChangeItem" DROP CONSTRAINT IF EXISTS "PriceChangeItem_changeId_fkey";
ALTER TABLE "PriceChangeItem" ADD CONSTRAINT "PriceChangeItem_changeId_fkey" FOREIGN KEY ("changeId") REFERENCES "PriceChange"("id") ON DELETE CASCADE ON UPDATE CASCADE;
