# G-16 · Raporlar modülü — ilk rapor "Satış ve Alış" (uygulama planı)

Durum: **Plan hazır, onay bekliyor** (29.11.2026). Kod yazılmadı. Kayıt: [GELISTIRMELER.md → G-16](../GELISTIRMELER.md)

## Amaç
Seçilen tarih aralığında:
- Ne kadar satıldı ve alındı? Döviz başına ayrı (TRY, USD, EUR), ayrıca hedef dövizde genel toplam.
- Kaç çift ve kaç kg satıldı ve alındı? Birimler asla birleşmez; ton kg'a çevrilir.
- Bunlar ürüne göre, müşteri kategorisine göre (alışta tedarikçi kategorisine göre) ya da cariye göre listelenir.
- Web menüsüne **Raporlar** sayfası gelir; mobilde mevcut Raporlar menüsüne de aynı rapor eklenir.
- Dashboard'da "Kasım: 38.750 kg hammadde, 12.400 çift taban sattınız" kartı olur.
- Altyapı, sonradan başka raporlar eklenebilecek şekilde kurulur.

**Kararlar (29.11):**
- Ülke/şehir, satış temsilcisi ve yurt içi/ihracat filtreleri bu sürümde **yok**.
- Ödeme durumu **en eskiden kapatma** ile hesaplanır, faturaya bağ kurulmaz.
- Satışta yalnız **faturalar** sayılır; irsaliye ayrımı yok.
- Ürünler **birime göre** ayrılır; sabit grup alanı eklenmez.

## 1. Mevcut veri modeli: ne var, ne eksik
| Konu | Var | Eksik / sorun |
|---|---|---|
| Satış faturası (`Invoice`) | Tarih ve döviz, `subtotal` (KDV hariç), `vatRate`, `total`. İade ayrımı `isReturn`. Durum `DRAFT/PENDING/PARTIAL/PAID/CANCELLED`. İndeks `(companyId, date)` | Fatura tarihinin **kuru kayıtlı değil**. Ödeme durumu faturaya bağlı değil (tahsilat cariye ait). |
| Satış kalemi (`InvoiceItem`) | `productId` (boş olabilir), `quantity`, `unitPrice`, `discount`, `total` (iskonto sonrası, KDV hariç) | **Birim kalemde yok.** Birim üründen okunuyor; ürünün birimi değişirse geçmiş bozulur. Serbest kalemin birimi yok. |
| Alış (`Purchase`) | Tarih, döviz, `total`, `isReturn`, `status`, tedarikçi | **KDV alanı yok** (net = brüt). Kalemsiz (yalnız toplam girilmiş) eski alışlar olabilir. |
| Alış kalemi (`PurchaseMaterial`) | `materialId` (kg) **ya da** `productId`, miktar `kgAmount`, fiyat `pricePerKg`; tutar = miktar × fiyat (`lib/purchase-lines.ts`) | Birim kopyası yok |
| Ürün / hammadde | `Product`: `code`, `name`, `unit` (çift, kg, ton, metre, adet, lt; `lib/order-units.ts`), `categoryId` → `ProductCategory`. `Material`: `name`, `category` (metin) | Yok |
| Müşteri / tedarikçi | `Customer.categoryId` → `CustomerCategory`, `Supplier.categoryId` → `SupplierCategory` | Yok |
| Kur | `Company.usdToTry/eurToTry` (yalnız güncel kur, cron `api/cron/update-rates`). Anlık TCMB (`api/tcmb-rates`). Çevirme `lib/fx.ts` | **Geçmiş tarih kuru tablosu yok** |
| Grafik / dışa aktarma | `recharts` (bağımlılıkta var, kullanılmıyor), `jspdf`, `xlsx`. Desen `lib/statement-export.ts` | Yok |
| Erişim | `lib/access.ts` `PAGE_KEYS`, `allowedPages` | Yeni `reports` izni gerekiyor |

## 2. Veritabanı (tek migration: `…_reports`)

Her ifade tekrar çalıştırılabilir. SQL PR açıklamasına konur ve "Çalıştırdım" denmeden birleştirilmez.

1. **`ExchangeRate`:** alanlar `date` DATE, `currency`, `rate`, `source`; birincil anahtar `(currency, date)`. Günlük TCMB döviz satış kuru tutulur.
2. **Birim kopyası:** `InvoiceItem.unit` ve `PurchaseMaterial.unit`.
   - Mevcut kayıtlar doldurulur: satış kalemi üründen; alış kalemi hammaddeyse `kg`, ürünse ürünün birimi.
   - Yeni kayıtlarda `lib/sale-invoice.ts`, fatura düzenleme ve `lib/purchase-lines.ts` birimi yazar.
3. **`SavedReport`:** favori filtre setleri. Alanlar `id`, `companyId`, `userId`, `kind`, `name`, `params` Json, `createdAt`; indeks `(companyId, userId, kind)`.
4. **İndeksler:** `Invoice(companyId, status, date)` ve `Purchase(companyId, status, date)`.

**Kur servisi** (`lib/exchange-rates.ts`):
- **`saveTodayRates()`:** mevcut cron'da çağrılır.
- **`rateOn(currency, date)`:** o gün ya da öncesindeki en yakın iş gününün kuru.
- **`backfillRates(from, to)`:** TCMB arşivinden (`kurlar/YYYYMM/DDMMYYYY.xml`) eksik günleri doldurur. İlk kurulumda bir kez çalışır: `tools/backfill-rates.ts`.

## 3. Genişletilebilir rapor altyapısı
- **`lib/reports/registry.ts`:** her rapor bir tanım. İçeriği:
  - `key`, başlık;
  - gruplamalar, filtreler, kolonlar;
  - hesap fonksiyonu.
- Raporlar sayfası, web/mobil ekranlar, dışa aktarma ve kayıtlı filtreler bu tanımdan beslenir. Yeni rapor = yeni tanım + hesap fonksiyonu.
- **Ortak parçalar:**
  - Dönem önayarları ve önceki eşit dönem (İstanbul saati).
  - Birim normalleştirme (ton/gr → kg).
  - Kur çevirme.
  - Ödeme durumu (en eskiden kapatma).
  - Web'de `ReportShell` (filtreler, etiketler, kayıtlı setler, dışa aktarma).
- **İlk rapor `sales-purchases`:**
  - Sekmeler: **Satış** (faturalar), **Alış** (alışlar), **Karşılaştırma** (döviz ve birim başına satış − alış).
  - "Listele" seçimi:
    - Satış: **Ürüne göre** (varsayılan) · **Müşteri kategorisine göre** · Müşteriye göre.
    - Alış: **Ürün/hammaddeye göre** · **Tedarikçi kategorisine göre** · Tedarikçiye göre.

## 4. API (hepsi `GET`; erişim: sahip/yönetici ya da `reports` izni; usta giremez)

**Ortak parametreler**
| Parametre | Açıklama |
|---|---|
| `side` | `sales \| purchases \| compare` |
| `groupBy` | `product \| customerCategory \| customer \| supplierCategory \| supplier` |
| `from`, `to` | Varsayılan bu ay |
| `customerIds`, `customerCategoryIds` | Satışta |
| `supplierIds`, `supplierCategoryIds` | Alışta |
| `productIds`, `productCategoryIds`, `materialIds` | |
| `units`, `currencies` | |
| `payment` | `paid \| pending \| overdue` |
| `rateMode` | `doc` (belge tarihi kuru, varsayılan) \| `today` |
| `target` | `TRY \| USD \| EUR` — genel toplamın dövizi |

1. **`/api/reports/sales-purchases`:** özet, trend, ilk 10, döviz dağılımı. Ek parametre `bucket=day|week|month`.
   ```ts
   { period, previous,
     rates:{ mode, target, note, missingDays },
     summary:{ byCurrency:[{currency, net, gross, returnsNet}], total:{currency, net, gross},
               qtyByUnit:[{unit, qty}], docCount, returnCount, partyCount,
               change:{ totalNet, qtyByUnit, docCount } },
     trend:[{ bucket, net, byCurrency }], top:{ byRevenue, byQty }, currencyMix,
     compare?:{ byCurrency:[{currency, sales, purchases, diff}], byUnit:[{unit, sold, bought}] } }
   ```
2. **`/api/reports/sales-purchases/rows`:** gruplanmış tablo, sunucuda sıralama ve sayfalama.
   - Parametreler: `sort`, `dir`, `page`, `pageSize` (≤200).
   - Satır alanları:
     - kimlik: `key`, `code`, `name`, `category`, `unit`;
     - miktar: `qty` (gruplamaya göre `qtyByUnit`);
     - tutar: `byCurrency:[{currency, net, avgUnitPrice}]`, `revenueTarget`, `share%`;
     - sayılar: `docCount`, `orderCount` (yalnız satış).
   - `subtotals`: `byUnit` ve `byCurrency`.
3. **`/api/reports/sales-purchases/rows/[key]/docs`:** belge satırları (tarih, belge no, cari, iade, miktar, birim fiyat, döviz, net, hedef döviz karşılığı, kullanılan kur) ve belge bağlantısı.
4. **`/api/reports/saved`** (GET/POST/DELETE): kayıtlı filtre setleri.
5. **`/api/dashboard`:** `monthlyQtyByUnit: { sold, bought }` eklenir.

**Hesap** (`lib/reports/sales-purchases.ts`): parametreli tek ham SQL.

Satış kalemleri:
- **Kaynak:** `InvoiceItem ⨝ Invoice ⨝ Product ⨝ Customer`.
- **Filtre:** `status NOT IN ('CANCELLED','DRAFT')`.
- **İşaret ve tutarlar:** `sign = isReturn ? -1 : 1`, `net = sign*ABS(total)`, `gross = net*(1+vatRate/100)`.

Alış kalemleri:
- **Kaynak:** `PurchaseMaterial ⨝ Purchase ⨝ Material/Product ⨝ Supplier`.
- **Tutar:** `net = gross = sign*ABS(kgAmount*pricePerKg)`.
- **Kalemsiz alış:** `Purchase.total` ile ayrı satır.

İkisinde ortak:
- **Birim:** `coalesce(kalem.unit, ürün.unit)`; ton → ×1000 kg, gr → ×0.001 kg.
- **Kur:** `LEFT JOIN LATERAL`, belge tarihi ya da öncesindeki en yakın kur.
- **Sıralama ve sayfalama:** SQL'de; ekran toplam hesaplamaz.

## 5. Ekranlar

**Web**
- **Menü:** **Raporlar** (`/raporlar`, izin `reports`); kullanıcı formuna izin, çeviriler `lib/i18n/translations.ts`'e.
- **`app/raporlar/page.tsx`:** rapor kartları (registry'den). "Satış ve Alış" etkin, diğerleri "Yakında".
- **`app/raporlar/[key]/page.tsx`:** `ReportShell` ve bileşenler:
  - **Sekmeler ve Listele seçimi.**
  - **Filtreler:**
    - Tarih önayarları: Bugün / Bu hafta / Bu ay / Geçen ay / Bu çeyrek / Bu yıl / Geçen yıl / Özel. Varsayılan Bu ay.
    - Aranabilir çoklu seçimler.
    - Kur: belge tarihi / bugün; hedef döviz.
    - Filtreler adres çubuğunda saklanır.
  - **Aktif filtre etiketleri:** tek tıkla kaldırılır; "Tümünü temizle" düğmesi.
  - **Kayıtlı filtre setleri (favori).**
  - **Özet kartları:** döviz başına net/brüt, genel toplam, birim başına miktar, belge ve cari sayısı, önceki dönem yüzdesi, kur notu.
  - **Grafikler** (recharts): trend (gün/hafta/ay), ilk 10 (ciro / miktar), döviz dağılımı.
  - **Tablo:** kolonlarda sıralama, sayfalama (`pager.tsx`). Satıra tıklayınca belge detay paneli; alt satırda birim ve döviz ara toplamları.
  - **Dışa aktarma:** Excel (`xlsx`) ve PDF (`jspdf`); filtreler ve kur dosyada yazar.
  - **Telefon görünümü:** kartlar tek sütun, filtreler alttan açılan panelde, tablo yatay kaydırılır.
- **Dashboard:** "Bu ay" kartı, örneğin "Satılan: 12.400 çift · 38.750 kg — Alınan: 22.000 kg". Tıklayınca rapor açılır.

**Mobil** (`mobile/src/app/(app)/raporlar/`)
- **`index.tsx`:** "Satış ve Alış" girişi.
- **`satis-alis.tsx`:**
  - Sekme ve Listele seçimi; tarih çipleri.
  - Filtreler alttan açılan panelde.
  - Özet kartları, basit trend (`react-native-svg`).
  - Liste ve sıralama.
- **`satis-alis/[key].tsx`:** belge satırları.
- **Paylaşma:** PDF olarak `expo-print` ile.

## 6. Uç durumlar
- **İptal ve taslak:** sayılmaz.
- **İade:** tutar ve miktar düşülür. Eski kayıtlarda iade negatif saklanmış olabilir, bu yüzden her zaman `ABS()*sign`. Eksi satır kırmızı gösterilir.
- **Kur eksikliği:**
  - Önceki iş gününün kuru kullanılır.
  - Hiç yoksa şirketin kayıtlı kuru, `missingDays` uyarısıyla.
  - Döviz başına toplamlar kurdan etkilenmez.
  - USD/EUR dışı döviz genel toplama "kur yok" notuyla katılmaz.
- **Karışık birimler:**
  - Asla tek toplamda birleşmez; ton ve gr kg'a çevrilir.
  - Birimsiz serbest kalem ciroya girer, miktara girmez.
  - Kategori ve cari gruplamasında miktar birim başına ayrı kolon olur.
- **Alış KDV'si:** alışta KDV yok (net = brüt); ekranda not.
- **Kalemsiz alış:** ciroya girer, miktara girmez.
- **Kategorisiz cari ya da ürün:** "Kategorisiz" grubu.
- **Ortalama birim fiyat:** döviz başına `net/qty`; miktar 0 ise "—".
- **Yuvarlama:** kart ve tablo aynı kaynaktan gelir, kuruş farkı olmaz.
- **Silinen ürün:** kalem açıklaması ve birim kopyası kullanılır.
- **Önceki dönem:** aynı uzunlukta önceki aralık; 0 ise "—".
- **Ödeme durumu (en eskiden kapatma):** dönem dışı belgeler de sıraya girer, avans ileri taşınır. Dövizler cari bakiye kurallarıyla çevrilir (`lib/money.ts`).
- **Saat ve firma ayrımı:** İstanbul saati; tüm sorgular `companyId` ile.

## 7. Geliştirme sırası ve test
1. **Migration, kur servisi, birim kopyası, backfill.** Birim test: hafta sonu kuru, şirket kuruna düşüş, XML ayrıştırma.
2. **Rapor altyapısı ve hesap katmanı.**
   - Birim testler: dönem, ton→kg, en eskiden kapatma.
   - API testi, fixture:
     - TRY/USD/EUR satış, iade, iptal, taslak;
     - ton birimli kalem, serbest kalem;
     - hammadde ve ürün alışı, kalemsiz alış;
     - kategorili ve kategorisiz cari.
   - Firma sızıntısı testi.
3. **Uç noktalar ve erişim:** 403, sıralama ve sayfalama. 50.000 kalemle performans; hedef 1 sn altı.
4. **Web Raporlar ekranı:** `/verify` turu, masaüstü ve 390 px telefon.
5. **Dışa aktarma:** ekrandaki değerlerle aynı olmalı.
6. **Dashboard kartı.**
7. **Mobil:** typecheck, lint, test, `expo export`, mobil web turu; derleme sayacına eklenir.
8. **PR'lar:**
   - PR-1: 1–3 (migration SQL açıklamada, "Çalıştırdım" beklenir).
   - PR-2: 4–6.
   - PR-3: 7.

## 8. Sonraki raporlar (aynı altyapıyla)
1. **Müşteri bazında satış:** en çok alanlar, son alım, değişim.
2. **Alacak yaşlandırma:** 0–30 / 31–60 / 61–90 / 90+ gün.
3. **Hammadde tüketimi:** satılan çiftlerin reçetesinden kg.
4. **Kârlılık:** satış − reçete maliyeti ve işçilik.
5. **Alış fiyatı trendi:** tedarikçi ve hammadde bazında.
6. **Sipariş performansı:** sevk oranı, termine uyum.
7. **Çek vade dağılımı.**
