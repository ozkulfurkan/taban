# SoleCost — Yeni Kullanıcı Gözüyle Uçtan Uca Test Raporu

**Tarih:** 01.12.2026 · **Sürüm:** `main` @ 31b9621 · **Kod değiştirilmedi** (yalnız inceleme, test ve rapor)

## Hazırlık ve yöntem
- **Teknoloji:** Next.js 14 (App Router) + Prisma 6 + PostgreSQL, NextAuth (JWT), Tailwind. Mobil uygulama ayrı (Expo, `mobile/`).
- **Yapı:**
  - 64 veritabanı modeli (Company, User, Customer, Supplier, Invoice, Purchase, Payment, Account, Cek, SoleOrder, OrderShipment, Dispatch, Product, Material, SoleCalculation …).
  - Yaklaşık 90 ekran: firma paneli, müşteri portalı (`/portal`) ve fasoncu portalı (`/portal/fason`).
- **Kimlik doğrulama akışı:**
  1. `/register` → `/api/signup`, doğrulama e-postası gider.
  2. `/api/auth/verify-email` → `/login?verified=1`.
  3. Giriş NextAuth credentials ile yapılır.
  4. Şifremi unuttum: `/forgot-password` → e-posta → `/reset-password?token=…`.
  - Korumalı sayfalar middleware ile `/login?callbackUrl=…` adresine yönlendirilir.
- **Ortam:** Uygulama lokal ayağa kaldırıldı (`taban_ci` test veritabanı, `npm run start`, :3000).
  - E-postalar gerçekten gönderilmedi; `NOTIFY_OUTBOX` dosyasına yazıldı.
  - TCMB kur servisi kapalıydı (`RATES_OFFLINE=1`).
  - Yalnız sahte veri kullanıldı (`qa-…@example.test`).
- **Test yöntemi:**
  - Playwright ile gerçek tıklama yapıldı; masaüstünde 1366 px, mobilde 375 px genişlik.
  - Her adımda ekran görüntüsü alındı: `test-raporu/screenshots/` (121 dosya).
  - Konsol ve ağ hataları her sayfada toplandı.
- **Otomatik testler:** Projenin kendi testleri de bu sürümde yeşil.
  - Unit: 97.
  - API + güvenlik: 215.
  - E2E: 77.

---

## 1. Özet

| Önem | Sayı |
| --- | --- |
| Kritik | 1 |
| Yüksek | 3 |
| Orta | 8 |
| Düşük | 6 |
| **Toplam** | **18** |

**Genel izlenim:** Uygulama sağlam bir temele sahip.
- 41 ekranın hiçbiri çökmedi, sonsuz "yükleniyor" durumunda kalmadı. Her ekran 1,3 saniyenin altında açıldı. 375 px'te sayfa yatayda taşmadı.
- Oturumsuz erişim ve başka firmanın verisine erişim (URL'deki id değiştirilerek) doğru şekilde engelleniyor; veri sızıntısı bulunmadı.
- Satış faturası → cari bakiye → ana sayfa → rapor → stok zinciri doğru hesaplıyor: 3 × 10,50 + %20 KDV = 37,80. Tahsilattan sonra bakiye 17,30 oldu.
- Sorunlar ağırlıkla iki yerde:
  - **(a) Varsayılan değerler:** para birimi USD, KDV %0, kur 1 TL. Türkiye'deki bir taban üreticisi için yanlış başlangıç değerleri.
  - **(b) Maliyet hesaplama ekranı:** döviz çevirisi yok, terimler kafa karıştırıcı.

**En acil 5 madde:**
1. **[Kritik] H-1:** "Taban Hesaplama" (`/calculations`) hammaddenin para birimini yok sayıyor. 50 TL/kg'lık hammadde "$50/kg" sayılıyor, maliyet 40 kat yüksek çıkıyor.
2. **[Yüksek] H-2:** E-posta büyük/küçük harf ayrımı yapılıyor. Aynı adres farklı harf büyüklüğüyle ikinci kez kaydedilebiliyor (iki ayrı firma açılıyor). Büyük harfle yazılan e-postayla giriş yapılamıyor.
3. **[Yüksek] H-3:** Yeni satış faturası her zaman KDV %0 ile açılıyor. Ayarlardaki "Varsayılan KDV Oranı" kullanılmıyor; KDV'siz fatura kesme riski var.
4. **[Yüksek] H-4:** Yeni firmada kur 1 USD = 1 TL ve fatura/hammadde para birimi USD varsayılan. TCMB'ye ulaşılamadığında tüm dövizli hesaplar yanlış çıkar.
5. **[Orta] H-5:** "Şifremi unuttum" kayıtlı olmayan e-posta için "sistemde kayıtlı değil" diyor. Saldırgan hangi e-postanın müşteri olduğunu öğrenebilir.

---

## 2. Hatalar tablosu

Önem sırasına göre listelendi. Ekran görüntüleri `test-raporu/screenshots/` altında.

| # | Ekran | Hata | Tekrarlama adımları | Beklenen | Gerçekleşen | Önem | İlgili dosya:satır | Ekran görüntüsü |
|---|---|---|---|---|---|---|---|---|
| H-1 | Maliyet → Taban Hesaplama (`/calculations/new`) | Hammaddenin para birimi yok sayılıyor; TL fiyat dolar diye hesaplanıyor | 1) Ayarlar'da kur: 1 USD = 40 TL. 2) Hammadde ekle: "TPR Granül", 50 **TRY**/kg. 3) Taban Hesaplama'da bu malzemeyi seç, brüt 200 g, fire %5 | 210 g × 50 TL/kg = 10,50 TL ≈ **$0,26** | Listede "TPR Granül (TL) (**$50,00/kg**)"; Malzeme Maliyeti **$10,50**; satış fiyatı $15,75 (40 kat fazla) | **Kritik** | `app/calculations/new/page.tsx:102, 236, 251` (dönüşüm yok; ürün ekranında `app/products/[id]/page.tsx:331` doğru yapılıyor) | `06-hesaplama-kur.png` |
| H-2 | Kayıt / Giriş | E-posta küçük harfe çevrilmiyor | 1) `QA-…@EXAMPLE.TEST` ile kayıt ol. 2) Aynı adresi küçük harfle `qa-…@example.test` olarak tekrar kaydet. 3) Doğruladıktan sonra büyük harfle giriş dene | 2. kayıtta "Bu e-posta adresiyle kayıtlı bir hesap zaten var"; harf büyüklüğünden bağımsız giriş | İki ayrı kullanıcı + iki ayrı **firma** açıldı (her ikisine "Hesabınız Oluşturuldu"). Büyük harfle giriş başarısız, küçük harfle başarılı | **Yüksek** | `app/api/signup/route.ts:23, 31`; `lib/auth-options.ts:110` | `01-kayit-basarili.png`, `01-kayit-ayni-eposta.png` |
| H-3 | Satışlar → Yeni Fatura | KDV oranı her zaman %0 başlıyor; firma ayarı kullanılmıyor | Ayarlar'da "Varsayılan KDV Oranı" %20 iken Yeni Fatura aç | KDV %20 seçili gelmeli | KDV seçimi **%0**; kullanıcı fark etmezse KDV'siz fatura kesilir. Listede %18 (eski oran) de duruyor | **Yüksek** | `app/components/document-editor/index.tsx:81` (`vatRate: '0'`) | `05-fatura-toplam.png`, `tour-mobil-invoices_new.png` |
| H-4 | Yeni firma: Ana sayfa / Fatura / Hammadde / Hesaplama | Varsayılan kur 1 TL ve varsayılan para birimi USD | Yeni kayıt ol, ana sayfaya bak; Yeni Fatura ve Malzeme Ekle formlarını aç | TL varsayılan; kur alınamazsa makul bir değer ya da işlem öncesi zorunlu kur girişi | "1 USD = 1,00 TL, 1 EUR = 1,00 TL" uyarısı. Fatura ve hammadde formları USD ile açılıyor; hesaplama ekranı "$" ile çalışıyor | **Yüksek** | `prisma/schema.prisma` (Company `usdToTry @default(1)`, çeşitli `currency @default("USD")`); `document-editor/index.tsx:81` | `tour-masaustu-dashboard.png`, `tour-mobil-invoices_new.png` |
| H-5 | Şifremi unuttum | Hesap varlığı ifşa ediliyor (kullanıcı adı tespiti) | `/forgot-password` sayfasına kayıtlı olmayan bir e-posta gir | "Bu adres kayıtlıysa bağlantı gönderildi" gibi nötr bir yanıt | API **404** ve "Bu e-posta adresi sistemde kayıtlı değil." mesajı | **Orta** (güvenlik) | `app/api/auth/forgot-password/route.ts:23` | `02-sifremi-unuttum.png` |
| H-6 | Giriş / Kayıt (tarayıcı dili Türkçe değilse) | Sayfa yarı İngilizce yarı Türkçe | Tarayıcı dili İngilizce iken `/login` ya da `/register` aç | Tutarlı tek dil (sektör kullanıcısı için Türkçe) | "Sign In to Your Account", "Login", "Email", "Password", "Don't have an account? Register" İngilizce; yan panel, "Şifremi unuttum", "Portallar", başarı penceresi Türkçe | **Orta** | `lib/i18n/language-context.tsx:33` (Türkçe olmayan tarayıcıda dil `en` oluyor; çeviri eksik) | `02-giris-dogrulanmamis.png`, `01-kayit-basarili.png` |
| H-7 | Alışlar → Yeni Alış | Alış belgesinde KDV hiç hesaplanmıyor | Yeni Alış aç | KDV oranı seçilebilmeli (indirilecek KDV) | KDV kodda sabit 0 (`isPurchase ? 0`), ekranda seçenek yok. Muhasebeci için eksik; bilinçli bir karar ise ekranda açıklanmalı | **Orta** (doğrulanmalı) | `app/components/document-editor/index.tsx:147` | `tour-masaustu-purchases_new.png` |
| H-8 | Taban Hesaplama | "Net Ağırlık" brütten büyük gösteriliyor | Brüt 200 g, fire %5 gir | Net ağırlık brütten küçük (ya da etiket "Fireli ağırlık") | "Net Ağırlık (g): **210.00g**": terim ters, ondalık ayracı nokta | **Orta** | `app/calculations/new/page.tsx:101` | `06-hesaplama-kur.png` |
| H-9 | Taban Hesaplama | Kâr marjı ≥ %100 girilince sonuç sessizce maliyet × 2 oluyor | Kâr marjı alanına 150 yaz | Uyarı ya da formülün açıklanması | `pm >= 100 ? totalCost * 2` (150 de 1000 de aynı sonucu verir, kullanıcı bilmez) | **Orta** | `app/calculations/new/page.tsx:122` | — |
| H-10 | Hesaplarım (API) | Hesap güncellemede bakiye gönderilmezse sunucu hatası (500) | `PUT /api/accounts/{id}` `{ name: 'X' }` (balance yok) | 400 ve anlaşılır mesaj, ya da bakiyeye dokunmama | `parseFloat(undefined) ?? 0` → NaN → **500** | **Orta** | `app/api/accounts/[id]/route.ts:17` | — |
| H-11 | Yeni Müşteri | Telefon ve VKN doğrulanmıyor | Telefon: "abc-telefon", VKN: "12" gir, kaydet | Telefon rakam olmalı; VKN 10, TCKN 11 hane uyarısı | İkisi de kaydedildi ve müşteri kartında öyle görünüyor | **Orta** | `app/customers/new/page.tsx`, `app/api/customers/route.ts` | `04-musteri-gecersiz-alanlar.png`, `07-tahsilat-form.png` |
| H-12 | Kayıt | Ad ve firma adı için uzunluk sınırı yok | Ad alanına 222, firma adına 179 karakter (HTML etiketli) gir | 100–150 karakter sınırı ve uyarı | Olduğu gibi kaydedildi (görüntülemede escape ediliyor, XSS yok) | **Orta** | `app/api/signup/route.ts:23, 43` | `01-kayit-basarili.png` |
| H-13 | İlk giriş | Yeni kullanıcıya eski "Yenilikler & Düzeltmeler (10 Mayıs 2026)" penceresi açılıyor | Yeni hesapla ilk kez giriş yap | Yeni kullanıcıya sürüm notu gösterilmemeli; ilk adımlar öne çıkmalı | Pencere karşılama adımlarını örtüyor; "Faturaya KDV girildiğinde tutar 0 görünüyordu, düzeltildi" gibi geçmiş hatalar listeleniyor | **Düşük** | `app/components/app-shell.tsx:80` | `10-ilk-acilis-masaustu.png`, `10-ilk-acilis-mobil.png` |
| H-14 | Liste başlıkları | Sayı ile çoğul ek birlikte kullanılıyor | Müşteriler / Ürünler / Faturalar listesine bak | "1 müşteri", "1 ürün", "1 fatura" | "1 **müşteriler**", "1 **ürünler**", "1 **faturalar**", "0 müşteriler" | **Düşük** | `app/products/page.tsx:207` (aynı kalıp müşteri ve fatura listelerinde) | `04-musteri-liste.png`, `07-satislar-liste.png` |
| H-15 | Başka firmanın kaydı (API) | Yanlış HTTP kodu (veri değişmiyor ama "başarılı" dönüyor) | Başka firmanın id'siyle: `PUT /api/customers/{id}`, `PUT /api/suppliers/{id}`, `DELETE /api/products/{id}`, `DELETE /api/payments/{id}`, `DELETE /api/accounts/{id}`, `DELETE /api/cek/{id}` | 404 | **200** dönüyor. Veritabanında hiçbir şey değişmediği doğrulandı; güvenlik açığı değil ama istemciyi yanıltır | **Düşük** | Örn. `app/api/products/[id]/route.ts:131-132` (`deleteMany` sonucu kontrol edilmiyor) | — |
| H-16 | Taban Hesaplama | Ondalık ayracı tutarsız | Hesaplama ekranına bak | Her yerde Türkçe virgül | "210.00g" (nokta) ile "$10,50" (virgül) aynı satırda | **Düşük** | `app/calculations/new/page.tsx` (netWeight `toFixed`) | `06-hesaplama-kur.png` |
| H-17 | Tahsilat / benzeri formlar | Kaydet pasifken nedeni yazmıyor | Tahsilat formunda tutar boş ya da "-5" iken Kaydet'e bak | "Tutar 0'dan büyük olmalı" gibi açıklama | Düğme sessizce pasif. Kullanıcı neden kaydedemediğini anlamıyor (kayıt formunda da aynı) | **Düşük** | Tahsilat formu (`app/customers/[id]`), `app/register/page.tsx` | `09-tahsilat-dolu.png` |
| H-18 | Ürün kaydı | Kaydettikten sonra düzenleme moduna geçiyor, açıklama yok | Yeni Ürün → Kaydet | "Ürün kaydedildi. Şimdi parçalarını ekleyin" gibi yönlendirme | `/products/{id}?edit=true` açılıyor; kullanıcı kaydın tamamlanıp tamamlanmadığını anlamıyor | **Düşük** | `app/products/new/page.tsx` | `04-urun-kayit-sonrasi.png` |

**Bulunmayanlar (iyi haberler):**
- **Çökme:** Hiçbir ekranda yok.
- **Sonsuz yükleme:** Hiçbir ekranda yok.
- **Kırık bağlantı ve düğme:** Hiçbir ekranda yok.
- **Mobil:** 375 px'te sayfa taşmıyor.
- **Uygulama kodundan konsol hatası:** Yok (yalnız beklenen 401 yanlış şifre denemeleri ve kur servisine ulaşılamamasından gelen 502).
- **Güvenlik başlıkları:** CSP, HSTS, X-Frame-Options ve nosniff mevcut.
- **Erişim kontrolü:**
  - Oturumsuz sayfa ve API erişimi engelleniyor.
  - Başka firmanın verisi okunamıyor ve değiştirilemiyor.
  - Firma sahibi admin uçlarına giremiyor.
- **Şifre kuralları:**
  - Zayıf şifrede kayıt düğmesi pasif.
  - Sıfırlama bağlantısı tek kullanımlık.
  - Doğrulama bağlantısı ikinci kez kullanılamıyor.
  - Doğrulanmamış hesap girişte "E-posta adresiniz henüz doğrulanmamış" ve "Tekrar gönder" seçeneğini görüyor.
- **Silme:** Açık bakiyesi olan müşteri silinemiyor ve neden açıkça yazıyor.
- **Arama:** Türkçe karakterlerle doğru çalışıyor ("şıkırdım" ve "SIKIRDIM" ile "Şıkırdım" bulunuyor).

---

## 3. Basitleştirme önerileri

Değerlendirme, teknolojiyle arası çok iyi olmayan bir taban üreticisi ya da muhasebeci gözüyle yapıldı.

| # | Ekran | Şu anki durum | Neden karmaşık | Önerilen basit hali | İş yükü | Etki |
|---|---|---|---|---|---|---|
| B-1 | İlk giriş | Sürüm notu penceresi, karşılama adımları, kur uyarısı ve widget ipucu aynı anda | Yeni kullanıcı ilk ekranda dört farklı mesaj görüyor; asıl yapacağı iş kayboluyor | Yeni hesapta sürüm notunu gösterme. Karşılama adımlarının ilki "Firma bilgileri ve kur" olsun; adımlar tamamlandıkça işaretlensin | Küçük | Yüksek |
| B-2 | Fatura, hammadde, hesaplama | Para birimi USD, KDV %0 ile başlıyor; tahsilatta kasa seçili gelmiyor | Her işlemde kullanıcı aynı düzeltmeyi elle yapıyor ve unutursa hata oluşuyor | Varsayılanlar: para birimi TRY (ya da firmanın seçtiği), KDV firma ayarından, tahsilatta müşterinin para birimindeki tek kasa otomatik seçili | Küçük | Yüksek |
| B-3 | Menü: "Maliyet Hesaplama" | Menüdeki bağlantı "Yeni Ürün" formunu açıyor (`/products/new?from=maliyet`); ayrıca ayrı bir "Taban Hesaplama" ekranı (`/calculations`) ve hammaddeci için `/hesaplayici` var | Aynı iş için üç kavram var. "Maliyet Hesaplama"ya tıklayan kullanıcı "Yeni Ürün" başlığı görünce yanlış yere geldiğini düşünüyor | Tek "Maliyet Hesaplama" ekranı olsun; hesaplamanın sonunda "Bu hesaplamadan ürün oluştur" seçeneği sunulsun. Eski ekran kaldırılsın ya da ürün ekranına yönlendirilsin | Orta | Yüksek |
| B-4 | Sol menü | 20'den fazla menü öğesi (Fasoncular, Fason Siparişleri, Personel Takip, Müşteri Portalı, Çek Portföyü…) | Küçük bir atölye bunların çoğunu kullanmıyor; aradığını bulmak zorlaşıyor | Ayarlar'da "Kullandığım modüller" seçimi; kapalı modüller menüde görünmesin. Firma tipine göre varsayılan set | Orta | Yüksek |
| B-5 | Müşteri kartı → Tahsilat | "Tahsilat/Ödeme" açılır menü → "Nakit / KK / Banka" → form (3 tık); kasa seçimi zorunlu ve boş | Günde defalarca yapılan iş için fazla adım | Kartta doğrudan "Tahsilat Al" düğmesi; ödeme türü (nakit/kart/banka/çek) formun içinde sekme olarak; kasa otomatik seçili | Küçük | Yüksek |
| B-6 | Pasif düğmeler (kayıt, tahsilat, sipariş) | Eksik ya da hatalı alanda Kaydet gri, açıklama yok | Kullanıcı neden olmadığını anlamıyor | Düğme her zaman tıklanabilir olsun; tıklayınca eksik alanı kırmızıyla işaretleyip "Tutar giriniz" gibi mesaj göstersin | Küçük | Orta |
| B-7 | Yeni Fatura → kalem ekleme | Ürün arayıp seçince ayrı bir pencere açılıyor (Miktar, Fiyat, İskonto, Açıklama, Ekle) | Her kalem için pencere aç-kapa gerekiyor; 10 kalemli faturada 20+ ek tık | Seçilen ürün doğrudan satıra eklensin; miktar ve fiyat satırda düzenlensin. Pencere yalnız "Detay" ile açılsın | Orta | Orta |
| B-8 | Yeni Fatura | "Gelişmiş Seçenekler"de Saat, Vade, İrsaliye No, Sevk Tarihi var; KDV en altta | Sık değişen KDV aşağıda kalıyor | KDV oranını başlığa, Para Birimi'nin yanına taşı; saat alanı görünmesin (sistem otomatik veriyor) | Küçük | Orta |
| B-9 | Taban Hesaplama | "Brüt Ağırlık", "Fire Oranı", "Net Ağırlık" ve formül açıklanmıyor | Terim ters (net > brüt) ve hesap kontrol edilemiyor | Etiket "Fire dahil ağırlık"; satırın altında "200 g + %5 fire = 210 g × 50 TL/kg = 10,50 TL" açıklaması | Küçük | Orta |
| B-10 | Mobil listeler (Satışlar, Ürünler, Rapor, Müşteri detayı) | Tablolar ekrandan geniş; yatay kaydırma gerekiyor (rapor tablosu 971 px) | Telefonda sütunlar gizli kalıyor, kaydırılabildiği belli değil | 640 px altında kart görünümü: başlık, tutar, tarih; detay dokununca açılsın | Orta | Orta |
| B-11 | Satış ve Alış Raporu | 8 dönem düğmesi, 7 filtre, 6 kur seçeneği ve 3 gruplama aynı anda görünüyor | İlk bakışta neye tıklayacağı belli değil | Varsayılan basit görünüm (Bu ay · Satış · Ürüne göre); "Filtreler" düğmesiyle diğerleri açılsın. Kur seçeneği "Gelişmiş" altına | Orta | Orta |
| B-12 | Müşteri formu | Para birimi ve kategori üstte, iletişim alt yarıda; telefon ve VKN serbest metin | Zorunlu olan yalnız ad, ama form uzun görünüyor | Yalnız "Ad" ve "Para birimi" görünsün; diğerleri "Fatura bilgileri (isteğe bağlı)" altında. VKN/TCKN hane kontrolü, telefon maskesi | Küçük | Orta |
| B-13 | Kayıt ve e-posta doğrulama | Kayıt → e-posta → bağlantı → giriş sayfası → tekrar e-posta + şifre | Doğrulamadan sonra kullanıcı bilgilerini yeniden yazıyor | Doğrulama bağlantısı oturumu da açsın ya da e-posta alanı dolu gelsin. Kayıt formuna "Şifre en az 8 karakter, harf ve rakam" kuralı baştan yazılsın | Orta | Orta |
| B-14 | Yeni Ürün | Kaydedince açıklamasız düzenleme moduna geçiyor | Kullanıcı tamamlandı mı anlamıyor | "Ürün kaydedildi ✓ — Maliyet için parçalarını ekleyin" bildirimi | Küçük | Düşük |
| B-15 | Dil | Türkçe olmayan tarayıcıda giriş ve kayıt İngilizce'ye dönüyor | Türkiye'deki İngilizce telefon kullanıcısı karışık dil görüyor | Varsayılan dil Türkçe; dil yalnız kullanıcı seçerse değişsin. Giriş sayfasına "TR / EN" anahtarı | Küçük | Orta |

### Az işle çok fark yaratacaklar
1. **B-2 Varsayılanlar:** TRY, firmanın KDV oranı, kasanın otomatik seçilmesi. H-3 ve H-4'ü de büyük ölçüde çözer.
2. **B-1 İlk giriş:** Yeni hesapta sürüm notu penceresi gösterilmesin; ilk adım "kur ve firma bilgisi" olsun.
3. **B-5 Tek tıkla "Tahsilat Al".**
4. **B-6 Pasif düğme yerine açıklamalı uyarı.**
5. **B-9 Hesaplama satırında formül açıklaması.** H-1 düzeltilirken birlikte yapılabilir.
6. **B-15 Varsayılan dil Türkçe.**
7. **H-14 Çoğul ekleri** ("1 müşteri").

---

## 4. Test edilemeyenler

| Kısım | Neden |
| --- | --- |
| Gerçek e-posta teslimi (spam klasörü, gecikme) | Ortamda e-posta gönderimi kapalı; içerikler outbox dosyasından okundu ve bağlantılar oradan açıldı |
| TCMB'den canlı kur | Test ortamında dış ağ kapalı (`RATES_OFFLINE`). Kur alınamadığı durum test edildi (H-4) |
| Mobil uygulama (iOS / Android, Expo) | Cihaz ya da simülatör yok. Yalnız web'in 375 px görünümü test edildi |
| Ödeme / abonelik ("aylık 500 ₺" sonrası) | Ödeme altyapısına istek atılmadı (talimat gereği) |
| Push bildirimleri | Cihaz gerektiriyor |
| Excel / PDF çıktılarının içeriği, logo ve Excel içe aktarma | Dosya indirme ve yükleme içerikleri ayrıntılı açılmadı; ekranlar ve düğmeler açıldı, hata yok |
| Büyük veriyle sayfalama | Yeni hesapta birkaç kayıt var. Sayfalama ve 1000+ kayıt performansı projenin otomatik testlerinde ve önceki ölçek testlerinde kapsanıyor |
| Süper admin paneli (`/admin`, `/logs`) | Normal kullanıcıya kapalı olduğu doğrulandı (`/yetkisiz`); admin hesabıyla gezilmedi |
| Müşteri ve fasoncu portalları, firma ağı, çok kullanıcılı roller (Editör / Görüntüleyici / Usta) | Bu turda yeni firma sahibi gözüyle bakıldı. Bu akışlar projenin 215 API/güvenlik testinde kapsanıyor ve yeşil |
| Ekran okuyucu ile erişilebilirlik | Otomatik araçla taranmadı. Fatura kalem penceresinde bazı alanların erişilebilir adı (label) olmadığı görüldü (Playwright etiketle bulamadı) |

---

*Ham bulgu kaydı ve test betikleri oturum çalışma klasöründe. Tüm ekran görüntüleri: `test-raporu/screenshots/`.*
