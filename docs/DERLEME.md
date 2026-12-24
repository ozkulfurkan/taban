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
| G-78e | Mobil ekranlar firma tipine göre (birim, beden, reçete, aşamalar); yeni tiplerde alışta son alış fiyatı önerilir; `mobile/app.json` 1.0.10 hazır. G-78 production'a alındıktan sonra derlenir | [#221](https://github.com/ozkulfurkan/taban/pull/221) |
| G-82 | Depolar, üretim, beden stoku, peşin tahsilat, koli birimi, tekrarlayan satış; belge düzenlemede numara ve koli bilgisi korunur. [#230](https://github.com/ozkulfurkan/taban/pull/230) production'a alındıktan sonra derlenir | [#231](https://github.com/ozkulfurkan/taban/pull/231) |
| G-16 | Satış ve Alış raporu: dönem, ürün / müşteri / kategori dökümü, PDF | [#233](https://github.com/ozkulfurkan/taban/pull/233) |
| G-8 | Portal ve siparişlerde mesajlaşma, iptal / değişiklik talebi, süzgeçler, irsaliye PDF'i | [#233](https://github.com/ozkulfurkan/taban/pull/233) |
| G-7/2 | Koli etiketi basma, kamerayla barkod okutma. **Yeni yerel modül:** `expo-camera`; mağaza derlemesi şart | [#233](https://github.com/ozkulfurkan/taban/pull/233) |
| G-1 | Türkçe / English, 1. aşama. **Yeni yerel modül:** `expo-localization` | [#233](https://github.com/ozkulfurkan/taban/pull/233) |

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
| 13.12.2026 | iOS (TestFlight + otomatik gönderim) | Sürüm **1.0.4**, yapı 25 ([#142](https://github.com/ozkulfurkan/taban/pull/142)). G-28c e-İrsaliye kartı (#138), G-9 sevk fişi ve G-27 PR-1 sevkte numara girişi (#139), G-21 numara tablosu ve G-27 PR-3 durum çizgisi / sevkiyat sil / kalanı kapat (#140), G-27 PR-2 hızlı sipariş (#141). EAS iOS 7e7770fe |
| 15.12.2026 | iOS (TestFlight + otomatik gönderim), Android (AAB, Play'e elle) | Sürüm **1.0.5** ([#176](https://github.com/ozkulfurkan/taban/pull/176)), iOS yapı 26, Android versionCode 5. PDF alt yazısı (#143), e-Fatura türleri (#147), e-İrsaliye PDF (#148), 0 tutarlı alış (#170). EAS iOS 9291c03a, Android f0775b2c |
| 16.12.2026 | iOS (TestFlight + otomatik gönderim) | Sürüm **1.0.6** ([#183](https://github.com/ozkulfurkan/taban/pull/183)), iOS yapı 27. G-49 yurt dışı müşteri, ülke ve şehir (#178); G-50 satış detayında İhracat etiketi ve teslim şartı (#179). EAS iOS 78a792e1 |
| 23.12.2026 | iOS (TestFlight + otomatik gönderim), Android (AAB, Play'e elle) | Sürüm **1.0.7** ([#205](https://github.com/ozkulfurkan/taban/pull/205), sürüm [#206](https://github.com/ozkulfurkan/taban/pull/206)), iOS yapı 28, Android versionCode 6. G-53 ekstrede iade kalemleri (#186), G-54 çek iade etiketi (#187), G-56–G-60 son alınan ürünler / satış kopyalama / risk / hatırlatıcılar (#188), G-55 ve G-64 makbuzlar (#194), G-65 e-postayla PDF (#196), G-68 ve G-69 renkli ekstre ve kur takipli çek (#200), G-71 maliyet hesaplama (#203), G-72 ana sayfa (#204). EAS iOS cd29540e, Android 8859ded6 |
| 23.12.2026 | iOS (TestFlight + otomatik gönderim), Android (AAB, Play'e elle) | Sürüm **1.0.8** ([#210](https://github.com/ozkulfurkan/taban/pull/210), sürüm [#211](https://github.com/ozkulfurkan/taban/pull/211)), iOS yapı 29, Android versionCode 7. G-73 sade cari ekranı (#207, #209), G-74 animasyonlu açılış (#208). EAS iOS 9001cc6c, Android c6a1d6f0 |
| 23.12.2026 | iOS (TestFlight + otomatik gönderim), Android (AAB, Play'e elle) | Sürüm **1.0.9** ([#214](https://github.com/ozkulfurkan/taban/pull/214), sürüm [#215](https://github.com/ozkulfurkan/taban/pull/215)), iOS yapı 30, Android versionCode 8. G-75 siparişten çıkış hatası ([#212](https://github.com/ozkulfurkan/taban/pull/212)); G-76 proforma fatura ([#214](https://github.com/ozkulfurkan/taban/pull/214)) |
