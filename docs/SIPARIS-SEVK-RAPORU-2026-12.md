# Sipariş → Sevk akışı: kullanıcı testi ve öneriler

**Tarih:** 2 Aralık 2026
**Ortam:** demo veritabanı (`taban_demo`), main @ a1e0b75 (G-26 dahil)
**Bakış açısı:** Bilgisayarı az kullanan bir tabancı. Telefonla sipariş alır, malı kısım kısım gönderir, fişi yazdırıp şoföre verir.
**Ekran görüntüleri:** `test-raporu/screenshots/siparis-sevk/` (repoya girmez)

Bu çalışmada uygulama kodu değiştirilmedi. Senaryolar tarayıcıda gerçek tıklamalarla yapıldı; demo veritabanına yalnızca test siparişleri yazıldı.

---

## 1. Kısa özet

Akış çalışıyor ve hesaplar doğru:
- kısmi sevk,
- fazla sevk,
- kalanı kapatma,
- sevk fişi,
- cariye işleme.

Sorun **anlaşılırlıkta**. Bilgisayarı az bilen biri için en büyük üç risk şunlar:

1. **Sevkiyatta boş bırakılan numara "hepsini gönder" demek.**
   - Kullanıcı yalnız 38 ve 39'a 20 yazdı, 40'ı boş bıraktı. Ekran "Bu sevkiyat: 60 çift" dedi, yani 40'ın tamamı da gidiyordu.
   - Gri yazılan "20" ipucu, kutu dolu gibi görünüyor.
   - Kaydedilirse cari ve stok yanlış olur. → `s4-02-tuzak-40-bos.png`
2. **Sevk etmenin iki ayrı yolu var.**
   - Sipariş sayfasında "Sevk fişi kes" (ayrı sayfa) ve "Yeni Sevkiyat" (sayfa içi form) yan yana duruyor.
   - İkisi de sevk ediyor ama alanları, yazdırması ve cariye işleme seçenekleri farklı. Kullanıcı hangisine basacağını bilemiyor.
3. **Yeni siparişte renk alanı yok, tek ürün girilebiliyor.**
   - "Siyah" ancak nota yazılabiliyor. Not, sevk fişindeki Renk kutusuna gelmiyor.
   - İki renk ya da iki ürün için ayrı ayrı sipariş açmak gerekiyor. Paket (çok kalemli) sipariş yalnız müşteri portalından gelebiliyor.

---

## 2. Senaryolar

| # | Senaryo | Etkileşim | Ne oldu |
|---|---|---|---|
| S1 | Telefonla gelen sipariş: Kaya Ayakkabı, Campus Taban, 38–40 × 20, siyah, termin | 9 | Kaydedildi (SIP-2026-0182). Renk nota yazıldı (`color` boş). Kayıttan sonra **siparişler listesine** dönüldü; açılan siparişi bulmak için listede aramak gerekti. |
| S2 | İki ürün / iki renk paket sipariş | — | **Yapılamadı.** Firma ekranında tek ürün seçilebiliyor. |
| S3 | Onayla → Üretime al → Hazır | 4 + onay | Kendi girdiğimiz sipariş "Sipariş onay bekliyor" kartıyla açıldı ("onaylayınca sipariş verene e-posta gider"). Firma içi kayıtta karşı taraf yok, kart kafa karıştırıyor. Durum değiştirmek için açılır listede 7 aşama var (Kalıplama, Boya/Apre, Paketleme); tabancı çoğunu kullanmaz. |
| S4 | İlk kısmi sevk: yalnız 38 ve 39 | 5 | Form açılınca hiçbir şey yazmadan "Bu sevkiyat: 60 çift" yazıyor. 40'a elle **0** yazmak gerekti. Sayfada iki "Kaydet" düğmesi var: Durum Güncelle ve Sevkiyat. Test betiği bile ilk denemede yanlışına bastı. |
| S4b | İrsaliye yazdırma | 1 | Sevkiyat kartındaki yazdır düğmesi çalışıyor. Sayfa içi formla yapılan sevkiyatta fiyat ve cari seçeneği formda yok, sonradan kartta giriliyor. |
| S5 | İkinci sevk "Sevk fişi kes" ile, 40'a 30 (10 fazla), cariye işle | 4 | Sevk fişi ekranı iyi: kalan, fiyat (kurla çevrilmiş), KDV, alt çubukta toplam ve "Kaydet ve fişi yazdır". Ancak **"Cari hesaba işle" varsayılan kapalı**; unutulursa satış cariye düşmüyor. **Renk kutusu boş geldi** (siparişte renk alanı olmadığı için). Fazla sevk kabul edildi, sipariş otomatik "Sevk Edildi" oldu, özet tabloda "Fazla +10" turuncu gösterildi (iyi). |
| S6 | Yanlış sevkiyatı düzelt / sil | 1 | Düzenle formu açılıyor, **Sil düğmesi yok**. Yanlış girilen sevkiyatı geri almanın yolu görünmüyor. |
| S7 | Kalanı kapat (müşteri vazgeçti) | 2 | Onay penceresi anlaşılır: "Kalan miktar sevk edilmeyecek ve sipariş 'Sevk Edildi' olarak kapanacak". Ancak "Sevk Edildi" etiketi yanıltıcı; tabancı için "Eksik kapandı" daha doğru. |
| S8 | Aynı akış telefonda (390 px) | — | Sayfa taşmıyor. Ancak: **numara tablosu yana kayıyor** (11 numaranın 6'sı görünüyor, 41–46 için sağa kaydırmak gerek); numara kutuları 43×32 px (parmak için küçük); "Siparişi Oluştur" en üstte, numaraları girince görünmüyor; telefonda Hammadde Seçimi numaralardan önce geliyor; sevk formu sayfanın ~660 px aşağısında, önce "Durum Güncelle" kartı geçiliyor. |
| S9 | Hatalar | — | Ayrıntılar §3'te. |

---

## 3. Bulgular (önem sırasıyla)

| No | Önem | Bulgu | Kanıt |
|---|---|---|---|
| SS-1 | **Yüksek** | Sevkiyat formunda boş numara kutusu "kalanın tamamı" sayılıyor. Kullanıcı yalnız gönderdiği numaraları yazınca diğerleri de gidiyor; fark yalnız küçük "Bu sevkiyat: 60 çift" yazısında. | `s4-01`, `s4-02` |
| SS-2 | **Yüksek** | Ürün seçmeden sipariş kaydedilebiliyor (yalnız müşteri ve numara). Liste ve sevkiyatta "Ürün" diye isimsiz satır çıkıyor. | S9, `s8-04` |
| SS-3 | **Yüksek** | Sevk fişinde "Cari hesaba işle" varsayılan kapalı. Fiyatlı fiş kesildi, cariye işlenmedi: müşteri borcu eksik kalır. | `s5-01` |
| SS-4 | Orta | Yeni siparişte renk alanı yok. Renk nota yazılıyor; sevk fişine, irsaliyeye ve faturaya gitmiyor (G-26 ile gelen renk sütunu boş kalıyor). | `s1-03`, `s5-01` |
| SS-5 | Orta | Firma ekranında çok kalemli (paket) sipariş girilemiyor. | S2 |
| SS-6 | Orta | Sevk etmenin iki yolu var ("Sevk fişi kes" ve "Yeni Sevkiyat"). Farkları anlatılmıyor. | `s3-02` |
| SS-7 | Orta | Sevkiyat silinemiyor; yalnız düzenlenebiliyor. | `s6-01` |
| SS-8 | Orta | Sevkiyat numara kutusuna "-5" yazılabiliyor (kayıtta reddedilir ama yazarken uyarı yok). | S9 |
| SS-9 | Orta | Yeni sipariş formu sayfa yenilenince ya da geri tuşuna basılınca tamamen boşalıyor. | S9 |
| SS-10 | Düşük | Kayıttan sonra açılan sipariş değil liste gösteriliyor. | `s1-04` |
| SS-11 | Düşük | "Siparişi Oluştur" pasifken nedeni yazmıyor (müşteri mi eksik, numara mı?). | S9 |
| SS-12 | Düşük | Firma içi siparişte "Sipariş onay bekliyor" kartı ve "sipariş verene e-posta gider" metni anlamsız. | `s3-01` |
| SS-13 | Düşük | Numara kutusuna 1.000.000 yazılabiliyor; makul üst sınır veya "emin misiniz" uyarısı yok. | S9 |
| SS-14 | Düşük | Kalanı kapatılan sipariş "Sevk Edildi" etiketi alıyor. | `s7-02` |

Sorunsuz bulunanlar:
- Çift tıklamada mükerrer sipariş oluşmadı.
- Harf yazılan numara kutusu harfi yok sayıyor.
- Fazla sevk turuncu "fazla +10" ile gösteriliyor.
- Sevk fişi ekranının alt çubuğu (toplam, KDV, kaydet ve yazdır) çok iyi.

---

## 4. Öneriler

Büyüklük: S = yarım gün, M = 1–2 gün, L = 3+ gün. "Mig." = veritabanı değişikliği gerekir.

### A. Hızlı sipariş girişi

| No | Sorun | Öneri | Kazanç | Büy. | Mig. |
|---|---|---|---|---|---|
| A-1 | Renk yok (SS-4) | Siparişe **Renk** kutusu: önceki renklerden öneri listesi + serbest yazma. Sevk fişine, irsaliyeye ve faturaya otomatik gelir. | Renk bir kez yazılır, belgelerde kendiliğinden çıkar | S | Hayır (`SoleOrder.color` zaten var) |
| A-2 | Numaraları tek tek yazmak | **Hızlı numara girişi**: "38'den 42'ye, her birinden [20]" → Doldur. Ayrıca "Hepsini temizle". | 5 numara için 5 yerine 1 giriş | S | Hayır |
| A-3 | Tekrar eden müşteriler | **"Son siparişini kopyala"**: müşteri seçilince son siparişinin ürün, renk ve numaraları tek tıkla gelir. | Düzenli müşteride sipariş 3 tıkla biter | S | Hayır |
| A-4 | Tek ürün (SS-5) | **"+ Başka ürün / renk ekle"**: aynı siparişe ikinci satır. Arka uçta paket sipariş (`orderItems`) zaten var. | İki renkli sipariş tek kayıt, tek sevk fişi | M | Hayır |
| A-5 | Ürünsüz kayıt (SS-2) | Ürün zorunlu olsun. Liste ürünleri **arama kutusuyla** seçilsin (kod ya da ad yazınca daralsın). | İsimsiz sipariş olmaz | S | Hayır |
| A-6 | Neden pasif? (SS-11) | Düğmenin altında "Eksik: müşteri, numara" yazsın. Kaydet düğmesi formun altında da olsun (telefonda yapışkan alt çubuk). | Takılan kullanıcı ne yapacağını görür | S | Hayır |
| A-7 | Kaybolan form (SS-9) | Yarım formu tarayıcıda taslak olarak tut; dönüşte "Yarım kalan siparişe devam et?" diye sor. | Telefon çalınca iş kaybolmaz | S | Hayır |
| A-8 | Kayıt sonrası (SS-10) | Kayıttan sonra **siparişin kendisini aç**, üstte yeşil "Sipariş kaydedildi" ve "Üretim çıktısı al / Yeni sipariş" kısayolları. | Bir sonraki adım hazır | S | Hayır |
| A-9 | Uzun form | (İsteğe bağlı) adım adım **sihirbaz**: Müşteri → Ürün ve renk → Numaralar → Termin → Özet. Hammadde seçimi "Gelişmiş" altına iner. | Az bilen kullanıcı kaybolmaz | M | Hayır |

### B. Sevk etme

| No | Sorun | Öneri | Kazanç | Büy. | Mig. |
|---|---|---|---|---|---|
| B-1 | Boş kutu = hepsi (SS-1) | Kutular **boş = 0** olsun. Üstte iki büyük düğme: **"Kalanın hepsi"** (tüm kutuları kalanla doldurur) ve **"Temizle"**. Her numaranın altında "kalan 20" kalsın. | Yanlışlıkla fazla mal gitmez; en sık iş yine tek tık | S | Hayır |
| B-2 | İki yol (SS-6) | Sipariş sayfasında **tek "Sevk Et" düğmesi**, sevk fişi ekranına gider (fiyat, cari, yazdırma tek yerde). Sayfa içi küçük form "Hızlı kayıt (fişsiz)" olarak menüye iner ya da kaldırılır. | "Hangisine basayım?" sorusu biter | M | Hayır |
| B-3 | Cari unutuluyor (SS-3) | "Cari hesaba işle" **varsayılan açık** (fiyat yetkisi varsa); kapalıysa düğmenin yanında "Cariye işlenmeyecek" uyarısı. | Satış cariye düşmeden kalmaz | S | Hayır |
| B-4 | Onaysız kayıt | Kaydetmeden önce **sade özet penceresi**: "Kaya Ayakkabı'ya 38'den 20, 39'dan 20 — toplam 40 çift, 3.850 TL gönderiliyor. Cariye işlenecek. Fiş yazdırılacak." [Geri] [Evet, gönder] | Son bakışta hata yakalanır | S | Hayır |
| B-5 | Silinemiyor (SS-7) | Sevkiyat kartına **"Sil / geri al"**: cariye işlendiyse satış da geri alınır, kalan yeniden açılır. Onay penceresiyle. | Yanlış girilen sevkiyat düzelir | M | Hayır |
| B-6 | Negatif (SS-8), çok büyük (SS-13) | Kutular yalnız rakam kabul etsin; kalanın 2 katını aşınca "Fazla sevk mi?" uyarısı. | Yazım hatası yakalanır | S | Hayır |
| B-7 | "Sevk Edildi" (SS-14) | Kalanı kapatılan siparişe **"Eksik kapandı"** rozeti; listede ayrı görünür. | Gerçek durum görülür | S | Hayır |
| B-8 | Toplu sevk | Sevkiyat ekranında **müşteri seç → açık siparişlerinin hepsi** listelenir, tek fişte birden çok sipariş (arka uçta var) — siparişten başlarken de "Bu müşterinin diğer açık siparişleri: 2 — ekle" kısayolu. | Aynı kamyona giden mal tek fiş | S | Hayır |

### C. Yazdırma

| No | Öneri | Büy. | Mig. |
|---|---|---|---|
| C-1 | Fişte **büyük yazılı toplam çift** ve "Kalan: 20 çift (40 no)" satırı. Şoför ve müşteri eksik var mı hemen görür. | S | Hayır |
| C-2 | Yazdırmadan önce **önizleme**, ardından "Bir kopya daha" düğmesi (müşteri + şoför + dosya). | S | Hayır |
| C-3 | Sevk edildikten sonra sipariş sayfasında "Fişi tekrar yazdır" görünür yerde. | S | Hayır |

### D. Telefon

| No | Öneri | Büy. | Mig. |
|---|---|---|---|
| D-1 | Numara girişi telefonda **alt alta kart**: "38 — [ – ] 20 [ + ]". Büyük (44 px) dokunma alanı, yana kaydırma yok. | M | Hayır |
| D-2 | Telefonda sırayla: Müşteri → Ürün → Numaralar → Termin → Not; Hammadde "Gelişmiş" altında. | S | Hayır |
| D-3 | Kaydet / Sevk Et düğmesi **altta sabit çubukta** (toplam çift ile birlikte). | S | Hayır |
| D-4 | Sipariş sayfasında telefonda önce "Sevk Et" ve sevk durumu, "Durum Güncelle" sonra. | S | Hayır |

### E. Yanlış işleme karşı güvenlik

| No | Öneri | Büy. | Mig. |
|---|---|---|---|
| E-1 | Sayfada tek birincil düğme: "Durum Güncelle" kartındaki Kaydet → "Durumu kaydet", sevkiyattaki → "Sevkiyatı kaydet". | S | Hayır |
| E-2 | Firma içi kayıtta "Onay bekliyor" kartı gösterilmesin (ya da sipariş doğrudan onaylı açılsın). | S | Hayır |
| E-3 | Durum listesini sadeleştir: ana aşamalar **Alındı → Üretimde → Hazır → Sevk edildi**; Kalıplama / Boya / Paketleme ayarlardan açılır. | S | Hayır |

### F. Bilgi ve bildirim

| No | Öneri | Büy. | Mig. |
|---|---|---|---|
| F-1 | Sipariş başında **tek bakışta durum çizgisi**: Alındı ✓ → Üretimde ✓ → Hazır ✓ → Kısmi sevk (40/60) → Cariye işlendi. | S | Hayır |
| F-2 | Listede termini geçen / 2 gün kalan siparişler kırmızı / turuncu; üstte "Bugün sevk edilecekler" kutusu. | S | Hayır |
| F-3 | Sevkiyat sonrası "Müşteriye WhatsApp ile bildir" (hazır metin: "Siparişinizin 40 çifti yola çıktı, kalan 20 çift…"). | S | Hayır |

---

## 5. Önerilen öncelik

1. **Hemen (hata riski):** B-1, B-3, A-5, B-4, E-1
2. **Kolaylık (çok kazandıran):** A-1, A-2, A-3, A-8, B-2, D-1, D-3
3. **Sonra:** A-4, B-5, B-7, C-1, C-2, F-1, F-2, E-2, E-3
4. **İsteğe bağlı:** A-9 sihirbaz, F-3 WhatsApp, B-8, A-7, D-2, D-4

Hiçbir öneri veritabanı değişikliği (migration) gerektirmiyor.

Ekran tasarımları (tıklanabilir prototip) ayrı bir sayfada yayımlandı: Yeni Sipariş, hızlı numara girişi, Sevk Et, özet onayı ve telefon görünümleri.
