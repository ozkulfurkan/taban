-- G-81c: depolar. Ana Depo kayıt değildir; mevcut stokların hepsi Ana Depo'da sayılır, veri taşınmaz.
ALTER TABLE "Invoice" ADD COLUMN IF NOT EXISTS "warehouseId" TEXT;

ALTER TABLE "Purchase" ADD COLUMN IF NOT EXISTS "warehouseId" TEXT;

ALTER TABLE "StockAdjustment" ADD COLUMN IF NOT EXISTS "warehouseId" TEXT;

ALTER TABLE "MaterialTransfer" ADD COLUMN IF NOT EXISTS "warehouseId" TEXT;

ALTER TABLE "ProductStockAdjustment" ADD COLUMN IF NOT EXISTS "materialWarehouseId" TEXT,
ADD COLUMN IF NOT EXISTS "warehouseId" TEXT;

ALTER TABLE "IncomingDocument" ADD COLUMN IF NOT EXISTS "warehouseId" TEXT;

CREATE TABLE IF NOT EXISTS "Warehouse" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "archivedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Warehouse_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "WarehouseStock" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "warehouseId" TEXT NOT NULL,
    "productId" TEXT,
    "materialId" TEXT,
    "quantity" DOUBLE PRECISION NOT NULL DEFAULT 0,

    CONSTRAINT "WarehouseStock_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "WarehouseTransfer" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "fromId" TEXT,
    "toId" TEXT,
    "date" TIMESTAMP(3) NOT NULL,
    "notes" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WarehouseTransfer_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "WarehouseTransferItem" (
    "id" TEXT NOT NULL,
    "transferId" TEXT NOT NULL,
    "productId" TEXT,
    "materialId" TEXT,
    "name" TEXT NOT NULL,
    "unit" TEXT NOT NULL,
    "quantity" DOUBLE PRECISION NOT NULL,

    CONSTRAINT "WarehouseTransferItem_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "Warehouse_companyId_name_key" ON "Warehouse"("companyId", "name");

CREATE INDEX IF NOT EXISTS "WarehouseStock_companyId_idx" ON "WarehouseStock"("companyId");

CREATE INDEX IF NOT EXISTS "WarehouseStock_productId_idx" ON "WarehouseStock"("productId");

CREATE INDEX IF NOT EXISTS "WarehouseStock_materialId_idx" ON "WarehouseStock"("materialId");

CREATE UNIQUE INDEX IF NOT EXISTS "WarehouseStock_warehouseId_productId_key" ON "WarehouseStock"("warehouseId", "productId");

CREATE UNIQUE INDEX IF NOT EXISTS "WarehouseStock_warehouseId_materialId_key" ON "WarehouseStock"("warehouseId", "materialId");

CREATE INDEX IF NOT EXISTS "WarehouseTransfer_companyId_date_idx" ON "WarehouseTransfer"("companyId", "date");

CREATE INDEX IF NOT EXISTS "WarehouseTransferItem_transferId_idx" ON "WarehouseTransferItem"("transferId");

CREATE INDEX IF NOT EXISTS "WarehouseTransferItem_productId_idx" ON "WarehouseTransferItem"("productId");

CREATE INDEX IF NOT EXISTS "WarehouseTransferItem_materialId_idx" ON "WarehouseTransferItem"("materialId");

ALTER TABLE "Invoice" DROP CONSTRAINT IF EXISTS "Invoice_warehouseId_fkey";
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_warehouseId_fkey" FOREIGN KEY ("warehouseId") REFERENCES "Warehouse"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Purchase" DROP CONSTRAINT IF EXISTS "Purchase_warehouseId_fkey";
ALTER TABLE "Purchase" ADD CONSTRAINT "Purchase_warehouseId_fkey" FOREIGN KEY ("warehouseId") REFERENCES "Warehouse"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "StockAdjustment" DROP CONSTRAINT IF EXISTS "StockAdjustment_warehouseId_fkey";
ALTER TABLE "StockAdjustment" ADD CONSTRAINT "StockAdjustment_warehouseId_fkey" FOREIGN KEY ("warehouseId") REFERENCES "Warehouse"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "MaterialTransfer" DROP CONSTRAINT IF EXISTS "MaterialTransfer_warehouseId_fkey";
ALTER TABLE "MaterialTransfer" ADD CONSTRAINT "MaterialTransfer_warehouseId_fkey" FOREIGN KEY ("warehouseId") REFERENCES "Warehouse"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "ProductStockAdjustment" DROP CONSTRAINT IF EXISTS "ProductStockAdjustment_warehouseId_fkey";
ALTER TABLE "ProductStockAdjustment" ADD CONSTRAINT "ProductStockAdjustment_warehouseId_fkey" FOREIGN KEY ("warehouseId") REFERENCES "Warehouse"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "ProductStockAdjustment" DROP CONSTRAINT IF EXISTS "ProductStockAdjustment_materialWarehouseId_fkey";
ALTER TABLE "ProductStockAdjustment" ADD CONSTRAINT "ProductStockAdjustment_materialWarehouseId_fkey" FOREIGN KEY ("materialWarehouseId") REFERENCES "Warehouse"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "IncomingDocument" DROP CONSTRAINT IF EXISTS "IncomingDocument_warehouseId_fkey";
ALTER TABLE "IncomingDocument" ADD CONSTRAINT "IncomingDocument_warehouseId_fkey" FOREIGN KEY ("warehouseId") REFERENCES "Warehouse"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Warehouse" DROP CONSTRAINT IF EXISTS "Warehouse_companyId_fkey";
ALTER TABLE "Warehouse" ADD CONSTRAINT "Warehouse_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "WarehouseStock" DROP CONSTRAINT IF EXISTS "WarehouseStock_warehouseId_fkey";
ALTER TABLE "WarehouseStock" ADD CONSTRAINT "WarehouseStock_warehouseId_fkey" FOREIGN KEY ("warehouseId") REFERENCES "Warehouse"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "WarehouseStock" DROP CONSTRAINT IF EXISTS "WarehouseStock_productId_fkey";
ALTER TABLE "WarehouseStock" ADD CONSTRAINT "WarehouseStock_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "WarehouseStock" DROP CONSTRAINT IF EXISTS "WarehouseStock_materialId_fkey";
ALTER TABLE "WarehouseStock" ADD CONSTRAINT "WarehouseStock_materialId_fkey" FOREIGN KEY ("materialId") REFERENCES "Material"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "WarehouseTransfer" DROP CONSTRAINT IF EXISTS "WarehouseTransfer_companyId_fkey";
ALTER TABLE "WarehouseTransfer" ADD CONSTRAINT "WarehouseTransfer_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "WarehouseTransfer" DROP CONSTRAINT IF EXISTS "WarehouseTransfer_fromId_fkey";
ALTER TABLE "WarehouseTransfer" ADD CONSTRAINT "WarehouseTransfer_fromId_fkey" FOREIGN KEY ("fromId") REFERENCES "Warehouse"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "WarehouseTransfer" DROP CONSTRAINT IF EXISTS "WarehouseTransfer_toId_fkey";
ALTER TABLE "WarehouseTransfer" ADD CONSTRAINT "WarehouseTransfer_toId_fkey" FOREIGN KEY ("toId") REFERENCES "Warehouse"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "WarehouseTransferItem" DROP CONSTRAINT IF EXISTS "WarehouseTransferItem_transferId_fkey";
ALTER TABLE "WarehouseTransferItem" ADD CONSTRAINT "WarehouseTransferItem_transferId_fkey" FOREIGN KEY ("transferId") REFERENCES "WarehouseTransfer"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "WarehouseTransferItem" DROP CONSTRAINT IF EXISTS "WarehouseTransferItem_productId_fkey";
ALTER TABLE "WarehouseTransferItem" ADD CONSTRAINT "WarehouseTransferItem_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "WarehouseTransferItem" DROP CONSTRAINT IF EXISTS "WarehouseTransferItem_materialId_fkey";
ALTER TABLE "WarehouseTransferItem" ADD CONSTRAINT "WarehouseTransferItem_materialId_fkey" FOREIGN KEY ("materialId") REFERENCES "Material"("id") ON DELETE SET NULL ON UPDATE CASCADE;

