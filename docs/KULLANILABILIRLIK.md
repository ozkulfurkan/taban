# Kullanılabilirlik denemesi ve öneriler (23 Aralık 2026)

Program beş firma tipiyle, boş bir firmadan başlanarak denendi. Önerilerin **tamamı web'de yapıldı**, hepsi `dev`'de:

| Öneri | PR |
| --- | --- |
| Ö-3, 4, 10–16 | [#224](https://github.com/ozkulfurkan/taban/pull/224) |
| Ö-1 | [#225](https://github.com/ozkulfurkan/taban/pull/225) |
| Ö-5, Ö-17 | [#226](https://github.com/ozkulfurkan/taban/pull/226) |
| Ö-2, Ö-9 | [#227](https://github.com/ozkulfurkan/taban/pull/227) (migration var) |
| Ö-6, Ö-7, Ö-8 | [#228](https://github.com/ozkulfurkan/taban/pull/228) |

Mobil karşılıkları [#231](https://github.com/ozkulfurkan/taban/pull/231) içinde (mağazaya gönderilmedi). Yeni öneriler: [ONERILER.md](ONERILER.md).

## Nasıl denendi
- **Tipler:** taban üreticisi, hammaddeci, ayakkabı üreticisi, genel üretim (gömlek), alım-satım / hizmet (zeytinyağı).
- **Akış:** kayıt → müşteri ve tedarikçi → ürün → alış → sipariş → sevk → satış → tahsilat → iade → ekstre → raporlar.
- **Ekran:** web 1440 ve 390 px; mobil uygulama tarayıcı sürümüyle.
- **Kullanıcılar:** yönetici; ayrıca üç yeni tipte usta, sınırlı muhasebe ve portal müşterisi.
- **Denenmedi:** gerçek telefon, gerçek e-Fatura / e-İrsaliye gönderimi, canlı veri.

## Sonuç
Akış beş tipte de baştan sona çalışıyor. Elle hesaplanan stok, bakiye ve toplamlar, aşağıdaki hammadde ekstresi dışında tuttu. Sayfa hatası ve yana taşma yok.

## Bulunup düzeltilenler
| Konu | Eskiden | Şimdi | PR |
| --- | --- | --- | --- |
| Kayıttan sonra gidilen sayfa | Satış ve alış → cari sayfası; hammadde, personel, fasoncu → liste | Kaydın kendi detayı; satış ve alışta "kaydedildi" kutusu | [#222](https://github.com/ozkulfurkan/taban/pull/222) |
| Reddedilen kayıt | 7 formda mesaj çıkmıyordu | Mesaj görünür, yazılanlar silinmez | [#222](https://github.com/ozkulfurkan/taban/pull/222) |
| Hammadde stok ekstresi | Müşteri iadesi giriş sayılıyordu (taban üreticisinde de) | Ekstre toplamı stokla tutar | [#223](https://github.com/ozkulfurkan/taban/pull/223) |
| İade faturasında stok düşümü | İade için ikinci kez hammadde düşülebiliyordu | Düğme yok, sunucu da reddeder | [#223](https://github.com/ozkulfurkan/taban/pull/223) |
| Alışta önerilen fiyat (yeni tipler) | Ürünün satış fiyatı | Son alış fiyatı; ilk alışta boş | [#223](https://github.com/ozkulfurkan/taban/pull/223), mobil [#221](https://github.com/ozkulfurkan/taban/pull/221) |
| Muhasebe kullanıcısının girişi | "Yetkiniz yok" ekranı | İzinli ilk sayfası | [#223](https://github.com/ozkulfurkan/taban/pull/223) |
| Yeni firmanın kuru | İlk gün 1 USD = 1 TL | Son bilinen kur | [#223](https://github.com/ozkulfurkan/taban/pull/223) |
| Metinler | Raporlarda "çift", sevk fişinde "S no", alış detayında "Stok: 0", ekstrede iki kez kod | Düzeltildi | [#223](https://github.com/ozkulfurkan/taban/pull/223) |

## Öneriler
Büyüklük: S = küçük, M = orta, L = büyük.

### Önce yapılması önerilenler
| No | Öneri | Neden | Kime | Büyüklük |
| --- | --- | --- | --- | --- |
| Ö-1 | Satış ve ekstre PDF'ini proforma tasarımına geçir | Satış PDF'inde **satıcı firmanın adı, logosu ve birim yok**; başlık renginiz yerine mavi. "Ada Mağaza" → "Ada Magaza". Müşteriye giden belge bu | Hepsi | M |
| Ö-2 | Üretimden stok girişi ("Üretildi: 50 adet") | Satış ürün stoğunu düşürüyor ama üretimi stoğa ekleyen adım yok. Üreticide stok hep eksiye iniyor, her satışta uyarı çıkıyor | Üç üretici tip | M |
| Ö-3 | "İlk adımlar" kartı | Yeni firma ana sayfada yalnız sıfırlar görüyor. Kart: firma bilgisi, ilk müşteri, ilk ürün, ilk satış; bitince kaybolur | Yeni üyeler | S |
| Ö-4 | Satış detayındaki düğmeleri sadeleştir | 11'e varan renkli düğme, telefonda ilk ekranın yarısı. Öneri: Yazdır, Tahsilat, e-Belge; kalanı "Diğer" menüsünde | Hepsi | S |
| Ö-5 | Satış ekranında peşin tahsilat ve "Kaydet ve yeni" | Peşin satışta kayıttan sonra ayrıca tahsilat girmek gerekiyor | En çok alım-satım | M |

### Sonra
| No | Öneri | Neden | Kime | Büyüklük |
| --- | --- | --- | --- | --- |
| Ö-6 | Birim çevrimi (1 koli = 12 adet) | Koliyle alıp adetle satan firma stoğu elle çeviriyor | Alım-satım | L |
| Ö-7 | Beden bazında stok | "M'den kaç kaldı" sorusu yanıtsız; stok ürün toplamında | Ayakkabı, tekstil | L |
| Ö-8 | Tekrarlayan satış (aylık bakım, kira) | Hizmet firması her ay aynı faturayı yeniden giriyor | Hizmet | M |
| Ö-9 | Fasonda ondalık miktar ve hammadde seçiminin kaydı | 12,5 metre yazılamıyor. "Kullanılacak hammaddeler" seçimi kaydedilmiyor. Migration gerekir | Üreticiler | M |
| Ö-10 | Bedeni ürün eklerken sor (web) | Web'de önce kaydedip sonra düzenlemek gerekiyor; mobilde ilk formda var | Ayakkabı, tekstil | S |
| Ö-11 | Tek sözcük: "Satış" | Menüde "Satışlar", sayfada "Faturalar" ve "Yeni Fatura" yazıyor | Hepsi | S |

### Küçük iyileştirmeler
| No | Öneri | Büyüklük |
| --- | --- | --- |
| Ö-12 | Ürün detayında boş fotoğraf kutusunu küçült; telefonda ilk ekranı kaplıyor | S |
| Ö-13 | Hazır olmayan raporları ("Yakında") listenin altında topla; 8 raporun 6'sı böyle | S |
| Ö-14 | Telefonda stok ekstresi ve personel tablolarını kart görünümüne çevir | M |
| Ö-15 | Kısmi sevkte sipariş adımları "Alındı"da kalıyor; "Kısmen sevk edildi" göster | S |
| Ö-16 | Yeni hammaddede birim hep kg geliyor; son kullanılan birimi öner | S |
| Ö-17 | Eski Teklif formunu proformayla birleştir (yalnız taban ve hammaddecide görünür) | M |

## Önerilen sıra
1. **Ö-1**: müşterinin gördüğü belge, etkisi en yüksek.
2. **Ö-3 ve Ö-4**: küçük; ilk izlenimi ve günlük kullanımı düzeltir.
3. **Ö-2**: üretici tiplerde stok ancak bununla anlamlı olur.
4. **Ö-5**: ön muhasebe için gelen firmaların günlük işi.
