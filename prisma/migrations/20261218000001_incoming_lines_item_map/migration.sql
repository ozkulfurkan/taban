-- Gelen e-fatura kalemleri, kalem eşleştirme zamanı ve tedarikçi kalemi → hammadde/ürün eşleştirme hafızası
-- AlterTable
ALTER TABLE "IncomingDocument" ADD COLUMN     "lines" JSONB,
ADD COLUMN     "matchedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "SupplierItemMap" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "supplierId" TEXT NOT NULL,
    "itemKey" TEXT NOT NULL,
    "materialId" TEXT,
    "productId" TEXT,
    "skip" BOOLEAN NOT NULL DEFAULT false,
    "factor" DOUBLE PRECISION NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SupplierItemMap_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SupplierItemMap_companyId_idx" ON "SupplierItemMap"("companyId");

-- CreateIndex
CREATE UNIQUE INDEX "SupplierItemMap_supplierId_itemKey_key" ON "SupplierItemMap"("supplierId", "itemKey");

-- AddForeignKey
ALTER TABLE "SupplierItemMap" ADD CONSTRAINT "SupplierItemMap_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupplierItemMap" ADD CONSTRAINT "SupplierItemMap_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "Supplier"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupplierItemMap" ADD CONSTRAINT "SupplierItemMap_materialId_fkey" FOREIGN KEY ("materialId") REFERENCES "Material"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupplierItemMap" ADD CONSTRAINT "SupplierItemMap_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;

