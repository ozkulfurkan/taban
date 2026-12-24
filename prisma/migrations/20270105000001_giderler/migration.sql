-- G-87: gider kategorisi. Dolu olan kasa / banka çıkışı giderdir; mevcut kayıtlar boş kalır, veri değişmez.
ALTER TABLE "Payment" ADD COLUMN IF NOT EXISTS "expenseCategory" TEXT;

CREATE INDEX IF NOT EXISTS "Payment_companyId_expenseCategory_idx" ON "Payment"("companyId", "expenseCategory");
