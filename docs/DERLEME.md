# Mobil derleme takibi

Expo'nun ücretsiz planındaki derleme hakkını korumak için mobil uygulama **toplu** derlenir:
mobil uygulamayı etkileyen **10 iş** (hata düzeltmesi ya da yeni geliştirme) birikince bir kez derlenir
(GitHub → Actions → **Mağazaya gönder (TestFlight / Play)** → platform **all**).

- Uygulamayı kullanılamaz yapan **acil** bir hata varsa beklemeden derlenir.
- Yalnızca web'i etkileyen işler sayılmaz; onlar Vercel'e anında gider.
- Her derlemeden sonra sayaç sıfırlanır ve aşağıya not edilir.
- **Sürüm numarası:** App Store'da yayınlanan sürüme yeni derleme gönderilemez. Her mağaza derlemesinden önce `mobile/app.json` içindeki `version` artırılır (1.0.1, 1.0.2…). Derleme numarasını EAS kendisi artırır.

## Derleme bekleyen mobil işler: 8 / 10

| İş | Açıklama | PR |
| --- | --- | --- |
| G-53 | İade faturası kalemleri müşteri ekstresinde (ortak `statement-rows`) | [#186](https://github.com/ozkulfurkan/taban/pull/186) |
| G-54 | Çek durumu "İade edildi" etiketi (mobil çek listesi) | [#187](https://github.com/ozkulfurkan/taban/pull/187) |
| G-56–G-60 | Son alınan ürünler üstte, satış kopyalama, risk uyarısı/çubuğu/form alanı, Panel ve cari hatırlatıcıları, Panel eksi stok kartının kaldırılması | [#188](https://github.com/ozkulfurkan/taban/pull/188) |
| G-55, G-64 | Mobilde makbuzlar: cari → Makbuzlar (bekleyenlerden kes, PDF / link paylaş, sil), tahsilat / ödemede "Makbuz da kes" | [#194](https://github.com/ozkulfurkan/taban/pull/194) |
| G-65 | Mobilde ekstre, fatura ve e-İrsaliyeyi e-postayla PDF gönderme | [#196](https://github.com/ozkulfurkan/taban/pull/196) |
| G-68, G-69 | Mobil ekstrede renkli kartlar; kur takipli çek ekleme ve "Kur takipli" sekmesi | [#200](https://github.com/ozkulfurkan/taban/pull/200) |
| G-71 | Mobilde Maliyet Hesaplama (tabancı ve hammaddeci), animasyonlu görsel | [#203](https://github.com/ozkulfurkan/taban/pull/203) |
| G-72 | Ana sayfa kutucukları gruplandı ve sadeleşti | [#204](https://github.com/ozkulfurkan/taban/pull/204) |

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
