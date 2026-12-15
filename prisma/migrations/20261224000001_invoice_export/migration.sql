-- e-Fatura İHRACAT: teslim şartı, taşıma şekli, kap cinsi ve adedi
ALTER TABLE "Invoice" ADD COLUMN "exportDeliveryTerms" TEXT,
  ADD COLUMN "exportTransportMode" TEXT,
  ADD COLUMN "exportPackageType" TEXT,
  ADD COLUMN "exportPackageCount" INTEGER;
