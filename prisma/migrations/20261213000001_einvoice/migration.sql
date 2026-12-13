-- AlterTable
ALTER TABLE "Company" ADD COLUMN     "city" TEXT,
ADD COLUMN     "district" TEXT,
ADD COLUMN     "email" TEXT,
ADD COLUMN     "mersisNo" TEXT,
ADD COLUMN     "taxOffice" TEXT,
ADD COLUMN     "tradeRegistryNo" TEXT,
ADD COLUMN     "website" TEXT;

-- AlterTable
ALTER TABLE "Customer" ADD COLUMN     "city" TEXT,
ADD COLUMN     "country" TEXT NOT NULL DEFAULT 'Türkiye',
ADD COLUMN     "district" TEXT,
ADD COLUMN     "einvoiceAlias" TEXT,
ADD COLUMN     "einvoiceCheckedAt" TIMESTAMP(3),
ADD COLUMN     "einvoiceUser" BOOLEAN;

-- AlterTable
ALTER TABLE "Dispatch" ADD COLUMN     "driverTckn" TEXT;

-- CreateTable
CREATE TABLE "EInvoiceSettings" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "provider" TEXT NOT NULL DEFAULT 'n11faturam',
    "serviceUrl" TEXT,
    "testMode" BOOLEAN NOT NULL DEFAULT false,
    "usernameEnc" TEXT,
    "passwordEnc" TEXT,
    "corporateCodeEnc" TEXT,
    "seriesFatura" TEXT NOT NULL DEFAULT 'FTR',
    "seriesArsiv" TEXT NOT NULL DEFAULT 'ARS',
    "seriesIrsaliye" TEXT NOT NULL DEFAULT 'IRS',
    "invoiceFooterText" TEXT,
    "notifyEmails" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "invoiceEmailSubject" TEXT,
    "invoiceEmailBody" TEXT,
    "incomingEnabled" BOOLEAN NOT NULL DEFAULT true,
    "showSaleNote" BOOLEAN NOT NULL DEFAULT true,
    "showBankInfo" BOOLEAN NOT NULL DEFAULT true,
    "showBalance" BOOLEAN NOT NULL DEFAULT false,
    "showProductCode" BOOLEAN NOT NULL DEFAULT true,
    "despatchEmailSubject" TEXT,
    "despatchEmailBody" TEXT,
    "vehiclePlates" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "drivers" JSONB NOT NULL DEFAULT '[]',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EInvoiceSettings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EDocument" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "profile" TEXT NOT NULL,
    "invoiceId" TEXT,
    "dispatchId" TEXT,
    "uuid" TEXT NOT NULL,
    "documentNo" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'QUEUED',
    "providerCode" TEXT,
    "message" TEXT,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "sentAt" TIMESTAMP(3),
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EDocument_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "EInvoiceSettings_companyId_key" ON "EInvoiceSettings"("companyId");

-- CreateIndex
CREATE UNIQUE INDEX "EDocument_invoiceId_key" ON "EDocument"("invoiceId");

-- CreateIndex
CREATE UNIQUE INDEX "EDocument_dispatchId_key" ON "EDocument"("dispatchId");

-- CreateIndex
CREATE UNIQUE INDEX "EDocument_uuid_key" ON "EDocument"("uuid");

-- CreateIndex
CREATE INDEX "EDocument_companyId_kind_createdAt_idx" ON "EDocument"("companyId", "kind", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "EDocument_companyId_documentNo_key" ON "EDocument"("companyId", "documentNo");

-- AddForeignKey
ALTER TABLE "EInvoiceSettings" ADD CONSTRAINT "EInvoiceSettings_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EDocument" ADD CONSTRAINT "EDocument_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EDocument" ADD CONSTRAINT "EDocument_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "Invoice"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EDocument" ADD CONSTRAINT "EDocument_dispatchId_fkey" FOREIGN KEY ("dispatchId") REFERENCES "Dispatch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

