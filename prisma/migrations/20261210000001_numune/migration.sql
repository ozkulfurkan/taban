-- Numune takibi (Sample, SampleItem). Tekrar çalıştırılabilir.
-- CreateTable
CREATE TABLE IF NOT EXISTS "Sample" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "no" TEXT NOT NULL,
    "customerId" TEXT,
    "prospectName" TEXT,
    "prospectPhone" TEXT,
    "prospectCity" TEXT,
    "status" TEXT NOT NULL DEFAULT 'REQUESTED',
    "requestedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sentAt" TIMESTAMP(3),
    "carrier" TEXT,
    "trackingNo" TEXT,
    "returnExpected" BOOLEAN NOT NULL DEFAULT false,
    "dueBackAt" TIMESTAMP(3),
    "returnedAt" TIMESTAMP(3),
    "deductStock" BOOLEAN NOT NULL DEFAULT true,
    "stockDeducted" BOOLEAN NOT NULL DEFAULT false,
    "charged" BOOLEAN NOT NULL DEFAULT false,
    "invoiceId" TEXT,
    "orderId" TEXT,
    "feedback" TEXT,
    "feedbackAt" TIMESTAMP(3),
    "notes" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Sample_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "SampleItem" (
    "id" TEXT NOT NULL,
    "sampleId" TEXT NOT NULL,
    "productId" TEXT,
    "description" TEXT NOT NULL,
    "color" TEXT,
    "sizes" JSONB,
    "quantity" DOUBLE PRECISION NOT NULL,
    "unit" TEXT NOT NULL DEFAULT 'çift',
    "unitPrice" DOUBLE PRECISION,
    "unitCost" DOUBLE PRECISION,

    CONSTRAINT "SampleItem_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "Sample_invoiceId_key" ON "Sample"("invoiceId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Sample_companyId_status_idx" ON "Sample"("companyId", "status");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Sample_companyId_sentAt_idx" ON "Sample"("companyId", "sentAt");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Sample_customerId_idx" ON "Sample"("customerId");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "Sample_companyId_no_key" ON "Sample"("companyId", "no");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "SampleItem_sampleId_idx" ON "SampleItem"("sampleId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "SampleItem_productId_idx" ON "SampleItem"("productId");

-- AddForeignKey
DO $$ BEGIN ALTER TABLE "Sample" ADD CONSTRAINT "Sample_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- AddForeignKey
DO $$ BEGIN ALTER TABLE "Sample" ADD CONSTRAINT "Sample_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- AddForeignKey
DO $$ BEGIN ALTER TABLE "Sample" ADD CONSTRAINT "Sample_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "Invoice"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- AddForeignKey
DO $$ BEGIN ALTER TABLE "Sample" ADD CONSTRAINT "Sample_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "SoleOrder"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- AddForeignKey
DO $$ BEGIN ALTER TABLE "SampleItem" ADD CONSTRAINT "SampleItem_sampleId_fkey" FOREIGN KEY ("sampleId") REFERENCES "Sample"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- AddForeignKey
DO $$ BEGIN ALTER TABLE "SampleItem" ADD CONSTRAINT "SampleItem_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

