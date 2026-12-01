-- G-20: Saati tam İstanbul 00:00 olarak kaydedilmiş belgelere, günü değiştirmeden kaydın oluşturulduğu saat verilir.
-- (Formlar yalnız gün gönderdiği için satış, alış, tahsilat/ödeme, çek ve sevk fişleri 00:00 kaydediliyordu.)
-- Tarihler UTC saklanır; İstanbul = UTC+3. Yalnız 00:00 olanlara dokunur, tekrar çalıştırılması güvenlidir.

UPDATE "Invoice" SET "date" = "date" + ((("createdAt" + interval '3 hours')::time) - time '00:00')
WHERE ("date" + interval '3 hours')::time = time '00:00' AND (("createdAt" + interval '3 hours')::time) <> time '00:00';

UPDATE "Purchase" SET "date" = "date" + ((("createdAt" + interval '3 hours')::time) - time '00:00')
WHERE ("date" + interval '3 hours')::time = time '00:00' AND (("createdAt" + interval '3 hours')::time) <> time '00:00';

UPDATE "Payment" SET "date" = "date" + ((("createdAt" + interval '3 hours')::time) - time '00:00')
WHERE ("date" + interval '3 hours')::time = time '00:00' AND (("createdAt" + interval '3 hours')::time) <> time '00:00';

UPDATE "Cek" SET "islemTarihi" = "islemTarihi" + ((("createdAt" + interval '3 hours')::time) - time '00:00')
WHERE ("islemTarihi" + interval '3 hours')::time = time '00:00' AND (("createdAt" + interval '3 hours')::time) <> time '00:00';

UPDATE "Dispatch" SET "date" = "date" + ((("createdAt" + interval '3 hours')::time) - time '00:00')
WHERE ("date" + interval '3 hours')::time = time '00:00' AND (("createdAt" + interval '3 hours')::time) <> time '00:00';
