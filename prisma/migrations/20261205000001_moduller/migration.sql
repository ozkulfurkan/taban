-- Öneri B-4: firma menüde kullanmadığı modülleri gizleyebilir. Boş liste = hepsi açık (mevcut firmalar değişmez).
ALTER TABLE "Company" ADD COLUMN IF NOT EXISTS "disabledModules" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
