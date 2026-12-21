-- Platform geneli ayarlar (ör. yeni destek talebi bildirim adresleri)
CREATE TABLE "PlatformSetting" (
    "key" TEXT NOT NULL,
    "value" JSONB NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "updatedByName" TEXT,
    CONSTRAINT "PlatformSetting_pkey" PRIMARY KEY ("key")
);
