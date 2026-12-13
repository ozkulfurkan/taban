# Mobil derleme takibi

Expo'nun ücretsiz planındaki derleme hakkını korumak için mobil uygulama **toplu** derlenir:
mobil uygulamayı etkileyen **10 iş** (hata düzeltmesi ya da yeni geliştirme) birikince bir kez derlenir
(GitHub → Actions → **Mağazaya gönder (TestFlight / Play)** → platform **all**).

- Uygulamayı kullanılamaz yapan **acil** bir hata varsa beklemeden derlenir.
- Yalnızca web'i etkileyen işler sayılmaz; onlar Vercel'e anında gider.
- Her derlemeden sonra sayaç sıfırlanır ve aşağıya not edilir.
- **Sürüm numarası:** App Store'da yayınlanan sürüme yeni derleme gönderilemez. Her mağaza derlemesinden önce `mobile/app.json` içindeki `version` artırılır (1.0.1, 1.0.2…). Derleme numarasını EAS kendisi artırır.

## Derleme bekleyen mobil işler: 6 / 10

| İş | Açıklama | PR |
| --- | --- | --- |
| G-28c | Sevkiyatın e-İrsaliye durumu ve PDF'i (gelen sipariş detayı) | [#138](https://github.com/ozkulfurkan/taban/pull/138) |
| G-9 | Sevk fişi: liste, form, detay, yazdır / PDF, cariye işle, düzenle / sil | [#139](https://github.com/ozkulfurkan/taban/pull/139) |
| G-27 (PR-1) | Sevkiyatta numara girişi, Kalanın hepsi, kaydetmeden önce özet | [#139](https://github.com/ozkulfurkan/taban/pull/139) |
| G-21 | Sipariş / Sevk edilen / Kalan numara tablosu (gelen, verilen, portal) | [#140](https://github.com/ozkulfurkan/taban/pull/140) |
| G-27 (PR-3) | Durum çizgisi, sıradaki adım, sevkiyat silme, Kalanı kapat, Eksik kapandı | [#140](https://github.com/ozkulfurkan/taban/pull/140) |
| G-27 (PR-2) | Hızlı sipariş: numara +/−, aralık doldurma, son siparişi kopyala, yarım form, kayıttan sonra kısa yollar, ürün renkleri | [#141](https://github.com/ozkulfurkan/taban/pull/141) |

Not: İlk Android derlemesi (Google Play dahili test, [#42](https://github.com/ozkulfurkan/taban/pull/42)) sayaçtan bağımsız yapılır; o derleme yukarıdaki işleri de Android'e getirir.

## Mağaza durumu

- **iOS:** App Store'da yayında (27.11.2026) — https://apps.apple.com/tr/app/solecost/id6836669345?l=tr
- **Android:** Google Play'de henüz yayında değil.

## Derleme geçmişi

| Tarih | Platform | İçerik |
| --- | --- | --- |
| 21.11.2026 | iOS | H-1…H-4, G-2…G-5 (#37–#40) |
| 25.11.2026 | iOS | **Acil:** App Store 3.1.1 reddi, uygulama içi kayıt kaldırıldı ([#63](https://github.com/ozkulfurkan/taban/pull/63)). Bekleyen işler de dahil: G-6 bildirim kutusu (#41), giriş alt yazısı (#43), Android ayarları (#44), fason portal düğmesi (#56), bildirim yoklaması 2 dk ve fotoğraf 1000 px (#62) |
| 28.11.2026 | iOS (TestFlight + App Store gönderimi), Android (yalnız derleme) | **Acil:** klavye giriş alanlarını kapatıyordu ([#78](https://github.com/ozkulfurkan/taban/pull/78)). Bekleyen işler de dahil: G-12 usta izinleri ve salt okunur siparişler, hammadde siparişi (#76, #78), şifre kuralı metni (#77) |
| 28.11.2026 | iOS | Sürüm **1.0.1** ile yeniden gönderim ([#79](https://github.com/ozkulfurkan/taban/pull/79)). Apple, 1.0.0 onaylandığı için Yapı 20'yi kabul etmedi (ITMS-90186/90062). İçerik bir önceki satırla aynı |
| 13.12.2026 | iOS (TestFlight + otomatik gönderim), Android (AAB, Play'e elle) | Sürüm **1.0.3** ([#134](https://github.com/ozkulfurkan/taban/pull/134)). GELISTIRMELER "Birleşti, mobil derleme bekliyor" tablosundaki tüm işler: numune, hammadde birimi, e-Belge kartı ve GİB onayıyla silme, gelen e-faturalar ve kalemleri, çek sahibi/makbuz, döviz tahsilat tutarı, tahsilat düzenleme/silme, sevkiyat cariye işleme, termin uyarısı, usta modu müşteri adı, firma kodu gizleme ve diğerleri. EAS iOS b85f4c91, Android aa19e23f |
