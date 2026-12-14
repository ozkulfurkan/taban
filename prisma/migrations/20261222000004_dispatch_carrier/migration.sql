-- e-İrsaliye: taşıyıcı firma, dorse plakası ve önceden düzenlenen faturanın bilgileri (hepsi isteğe bağlı)
ALTER TABLE "Dispatch" ADD COLUMN "carrierTaxId" TEXT;
ALTER TABLE "Dispatch" ADD COLUMN "carrierTitle" TEXT;
ALTER TABLE "Dispatch" ADD COLUMN "carrierCity" TEXT;
ALTER TABLE "Dispatch" ADD COLUMN "carrierDistrict" TEXT;
ALTER TABLE "Dispatch" ADD COLUMN "trailerPlate" TEXT;
ALTER TABLE "Dispatch" ADD COLUMN "invoiceRefNo" TEXT;
ALTER TABLE "Dispatch" ADD COLUMN "invoiceRefDate" TIMESTAMP(3);
