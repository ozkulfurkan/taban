-- Sevk fişinde "Siparişte kalan" satırı isteğe bağlı (varsayılan kapalı)
ALTER TABLE "PrintSettings" ADD COLUMN IF NOT EXISTS "showLeft" BOOLEAN NOT NULL DEFAULT false;
