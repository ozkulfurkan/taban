-- Gelen e-belgeler (entegratörden çekilir, alışa bağlanır) ve son eşitleme zamanı
-- AlterTable
ALTER TABLE "EInvoiceSettings" ADD COLUMN     "incomingSyncedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "IncomingDocument" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "kind" TEXT NOT NULL DEFAULT 'EFATURA',
    "uuid" TEXT NOT NULL,
    "documentNo" TEXT NOT NULL,
    "issueDate" TIMESTAMP(3) NOT NULL,
    "senderTaxId" TEXT,
    "senderName" TEXT,
    "currency" TEXT NOT NULL DEFAULT 'TRY',
    "payable" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "taxTotal" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "profile" TEXT,
    "typeCode" TEXT,
    "status" TEXT NOT NULL DEFAULT 'NEW',
    "response" TEXT,
    "purchaseId" TEXT,
    "fetchedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "IncomingDocument_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "IncomingDocument_purchaseId_key" ON "IncomingDocument"("purchaseId");

-- CreateIndex
CREATE INDEX "IncomingDocument_companyId_status_issueDate_idx" ON "IncomingDocument"("companyId", "status", "issueDate");

-- CreateIndex
CREATE UNIQUE INDEX "IncomingDocument_companyId_uuid_key" ON "IncomingDocument"("companyId", "uuid");

-- AddForeignKey
ALTER TABLE "IncomingDocument" ADD CONSTRAINT "IncomingDocument_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IncomingDocument" ADD CONSTRAINT "IncomingDocument_purchaseId_fkey" FOREIGN KEY ("purchaseId") REFERENCES "Purchase"("id") ON DELETE SET NULL ON UPDATE CASCADE;

