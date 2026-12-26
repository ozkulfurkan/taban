# Devir notu: Instagram 5–11 Aralık serisi

_Güncelleme: 5 Aralık 2026_

## 1. Hedef
- Numune takibi özelliğini anlatan görseller hazırlamak ve paylaşım planına eklemek.
- 5–11 Aralık 2026 boyunca her gün 2 post ve 2 story'yi otomatik paylaşmak (saatler Europe/Istanbul):
  - post 09:38 ve 18:38,
  - story 12:37 ve 21:37.
- Eski 14 günlük serinin paylaşılmamış 11–14. günlerini bu takvime yerleştirmek.

## 2. Son durum
- [PR #117](https://github.com/ozkulfurkan/taban/pull/117) main'e birleşti (commit `9557d17`).
  - CI'daki "test" işi geçti.
  - Vercel üretim yayını "success".
- İki zamanlanmış görev yeni takvime göre güncellendi. Yeni görev açılmadı, geçmiş korundu.

  | Görev | ID | Zamanlama |
  |---|---|---|
  | SoleCost Instagram post | `trig_01VrrxtYpkW96Y3ji3eV8TDo` | `CRON_TZ=Europe/Istanbul 38 9,18 * * *` |
  | SoleCost Instagram story | `trig_01WUhDpvzDV9H2CAMgAFKors` | `CRON_TZ=Europe/Istanbul 37 12,21 * * *` |

- Görevler yeni takvimle bugün ilk kez çalıştı:
  - post 09:38'de,
  - story 12:37'de.
  - Görev listesi yalnız çalışma saatini gösteriyor, paylaşımın sonucunu göstermiyor.
  - Hata olsaydı telefona bildirim gelecekti. Sonucu Instagram hesabından kontrol et.
- Sıradaki çalışmalar bugün post 18:38, story 21:37.
- Demo veritabanında açılan geçici kayıtlar silindi, ürün stokları eski değerlerine döndü.
- `tools/ig-seri` dosyaları main'deki birleştirme commit'iyle aynı (fark yok).

**Takvim:**

| Tarih | A (post 09:38, story 12:37) | B (post 18:38, story 21:37) |
|---|---|---|
| 5 Ara | Numune: kime hangi numune gitti? | Bildirimler (eski gün 11) |
| 6 Ara | Sevk fişi | Numune raporu: siparişe dönüş oranı |
| 7 Ara | Kısmi sevk | Stok (eski gün 12) |
| 8 Ara | Numune: kg ile numune, ücretli numune cariye | Koli etiketi |
| 9 Ara | Parça parça renk | Döviz / kasa (eski gün 13) |
| 10 Ara | Numune: aday firma → müşteri | Siparişte gereken hammadde kg |
| 11 Ara | iPhone uygulaması | Kapanış çağrısı (eski gün 14) |

## 3. İlgili dosyalar
- **`tools/ig-seri/series.mjs`:** Takvim. Her slot için başlık, alt yazı, görselin hangi ekran görüntüsünden ve nasıl kırpılacağı ve paylaşım metni. Eski günler `old: NN` ile işaretli.
- **`tools/ig-seri/render.mjs`:** HTML şablonları Playwright ile JPEG'e çevirir.
  - Çalıştırma: `node tools/ig-seri/render.mjs [slot,...]`
  - Ölçüler: post 1080×1350, story 1080×1920.
  - İki tema var: `dark` (bordo) ve `light` (krem).
- **`tools/ig-seri/shots/`:** Kaynak ekran görüntüleri ve logo.
  - `p-*`: web uygulamasının telefon görünümü.
  - `w-*`: masaüstü görünüm.
  - `m-*`: iPhone uygulaması.
- **`tools/ig-seri/fonts/`:** Başlık fontu Fraunces (latin ve latin-ext).
- **`public/ig/seri2/`:** 20 JPEG, adları `2026-12-DD-{a,b}-{post,story}.jpg`.
- **`public/ig/gun-11..14-{post,story}.jpg`:** Eski serinin B slotlarında kullanılan görselleri.
- **Scratchpad'deki yardımcı dosyalar** (kalıcı değil, konteyner kapanınca silinebilir):
  - `gen-prompts.mjs`: görev metinlerini `series.mjs`'ten üretir.
  - `prompt-post.txt` ve `prompt-story.txt`: görevlere yüklenen metinler.

## 4. Yapılan değişiklikler
- **Ekran görüntüleri:**
  - Demo veritabanına (taban_demo, :3001) sahte kayıtlar eklendi:
    - 10 numune: bekleyen, müşteride, beğenilen, beğenilmeyen, siparişe dönen, aday firma ve ücretli numune örnekleri,
    - iki parçalı (1.RENK / 2.RENK) bir ürün,
    - 600 çiftlik bir sipariş ve kısmi sevk.
  - Web'in masaüstü ve telefon görünümünden ekran görüntüleri alındı.
  - Hammaddeci görünümü için firma türü geçici olarak hammaddeciye çevrildi, sonra geri alındı.
  - İş bitince tüm kayıtlar API ve veritabanı üzerinden silindi.
- **Görseller:** `tools/ig-seri` aracı yazıldı. Mevcut serinin bordo/krem tarzında 10 konu için 20 görsel üretildi.
- **Metinler:**
  - 10 yeni metin yazıldı: eski serinin kapanış satırı ve hashtag'leri kullanıldı, numune postlarına `#numune` eklendi.
  - Eski 11–14. günlerin metinleri değiştirilmeden alındı.
  - Yalnız uygulamada gerçekten olan özellikler anlatıldı.
- **Görevler:**
  - Zamanlama günde ikiye çıkarıldı.
  - Görev metinleri tarih + slot (A: 15:00 öncesi, B: sonrası) → görsel adresi ve metin listesine çevrildi.
  - Aynı paylaşımın tekrarlanmasını önleyen kontroller eklendi:
    - post: bugün paylaşılan bir postun metni bu slotun ilk satırıyla başlıyorsa paylaşmaz,
    - story: A slotunda bugün 1, B slotunda 2 story varsa paylaşmaz.
  - 12 Aralık sabahı "seri bitti" bildirimi eklendi.
  - Görevler denemek için elle tetiklenmedi, çünkü tetiklemek gerçek paylaşım yapar.
- Uygulama kodunda değişiklik yok.

## 5. Neyin neden tutmadığı
- **Postgres kapalıydı.** Konteyner yeniden başlamıştı. Çözüm: `service postgresql start`.
- **Masaüstü ekran görüntüleri postta okunmuyordu.** Numune listesi ve rapor tabloları çok genişti; 1080 piksellik postta yazılar çok küçük kaldı. Çözüm: web'in telefon görünümü (390×844) telefon çerçevesinde gösterildi.
- **İlk kırpmalar kaydı.** Önizlemede görüntüler küçültülmüş geliyordu (×1.03, sevk fişinde ×1.12). Koordinatlar bu oranlara göre gerçek piksele çevrildi.
- **Başlıklar sıkışık ve ince göründü.** Fraunces'ın `opsz 144` ayarından kaynaklanıyordu; `opsz 48` yapıldı.
- **Büyük harfte Türkçe İ kayboldu.** "FİŞİ" "FIŞI", "İHTİYACI" "IHTIYACI" olarak çıkıyordu. Çözüm: HTML'e `lang="tr"` eklendi.
- **Sevk ekranının görüntüsü işe yaramadı.** Müşterinin diğer açık siparişleri listeyi kaplıyordu. Onun yerine yazdırılan sevk fişi ve sipariş detayındaki "Sevk durumu" kullanıldı.
- **Mobil uygulamadaki numune ekranları kullanılmadı.** Bu ekranlar 8 Aralık EAS derlemesinden önce mağazada yok. Numune görsellerindeki telefon ekranları web uygulamasının telefon görünümü.
- **Görsel adresleri bu ortamdan doğrulanamadı.** Konteynerin vekil sunucusu solecost.com'a izin vermiyor (403); web-fetch'te de DNS hatası alındı. Bu yüzden 28 adres `curl` ile kontrol edilemedi. Doğrulama yalnız Vercel üretim yayınının "success" durumuyla yapıldı. Adres açılmazsa görev paylaşmadan durup bildirim gönderiyor.

## 6. Sıradaki adım
1. **Bugünkü paylaşımları kontrol et.** 09:38 post ve 12:37 story Instagram'da (@sole.cost) görünmeli. Hata bildirimi geldiyse görsel adresini tarayıcıda aç, örneğin `https://solecost.com/ig/seri2/2026-12-05-a-post.jpg`.
2. **11 Aralık akşam metnine karar ver.** Eski 14. günün metni "İki haftadır SoleCost'un neler yaptığını anlatıyoruz" diye başlıyor. Değişecekse `series.mjs`'te değil, post görevinin metninde güncelle (`update_trigger`).
3. **12 Aralık sonrasını planla.** Görevler 12 Aralık'tan sonra hiçbir şey paylaşmaz; post görevi 12 Aralık sabahı bildirim gönderir. İki seçenek var:
   - yeni seri: `series.mjs` + `render.mjs` ile yeni görseller ve görev metinleri,
   - görevleri kapatmak: `enabled=false`.
4. **Mobil numune postu:** 8 Aralık Expo derlemesi mağazaya çıktıktan sonra iPhone uygulamasındaki numune ekranlarıyla bir post hazırlanabilir.
