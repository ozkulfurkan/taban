# Geliştirme önerileri (24 Aralık 2026)

34 öneri. Büyüklük: S küçük, M orta, L büyük. Sıra: önce, sonra, ileride. Numaralar [KULLANILABILIRLIK.md](KULLANILABILIRLIK.md) listesinden devam eder.

**İlk beş:** Ö-36 Geciken alacaklar listesi · Ö-30 Muhasebeciye ay sonu dosyası · Ö-26 Gider takibi · Ö-18 Kamerayla barkod ve QR okutma · Ö-27 Üretim iş emri ve aşama takibi

## Mobil uygulama
Telefon, masada olmayan kişinin aracı: depocu, usta, sahada satış yapan, tahsilata giden.

| No | Öneri | Ne yapar | Bugün | Kime | Büyüklük | Sıra |
| --- | --- | --- | --- | --- | --- | --- |
| Ö-18 | Kamerayla barkod ve QR okutma | Ürünü okut: stok gör, sayım yap, satışa ekle, depoya taşı. Koli etiketini okutunca kolinin içi gelir. | Etiket ve barkodla stok girişi web’de var; telefonda kamera okuması yok. | Depocu, al-sat firması | M | Önce |
| Ö-19 | “Bugün” ekranı | Uygulama açılınca yapılacaklar tek listede: vadesi gelen tahsilat, bugünkü çek, sevke hazır sipariş, eksiye düşen stok. Dokununca işlem açılır. | Bilgiler ayrı ekranlarda; ana sayfa kutulardan oluşuyor. | Firma sahibi | M | Önce |
| Ö-20 | Fişin ve belgenin fotoğrafını ekleme | Alışa, ödemeye, sevk fişine, çeke fotoğraf eklenir. Kâğıt kaybolsa da kayıt durur. | Fotoğraf yalnız ürün ve logoda var. | Hepsi | M | Sonra |
| Ö-21 | Teslimatta imza ve fotoğraf | Şoför telefonda teslim alanın adını, imzasını alır; fişe işlenir, müşteriye gider. | Sevk fişi çıktısında imza yeri var, dijital imza yok. | Sevkiyat yapanlar | M | Sonra |
| Ö-22 | İnternetsiz çalışma | Müşteri, ürün ve stok listesi çevrimdışı açılır; yazılan satış ve sayım bağlantı gelince gönderilir. | İnternet yoksa kayıt yapılamıyor. | Depo, saha satışı | L | İleride |
| Ö-23 | Kayıtta tek dokunuş | Kaydedildi ekranında “WhatsApp’tan gönder” ve “Yazdır” hazır durur. | PDF paylaşımı var ama detayda ikinci adım. | Hepsi | S | G-84: dev'de |
| Ö-24 | Telefonun ana ekranından kısayol | Simgeye basılı tutunca Yeni satış, Tahsilat, Barkod okut. Sonra bakiye ve çek için küçük pencere (widget). | Yok. | Firma sahibi | S | Sonra |
| Ö-25 | Bluetooth fiş yazıcısı | Sahada 80 mm tahsilat makbuzu ve sevk fişi basar. | Yazdırma telefonun yazıcı penceresinden. | Saha satışı | L | İleride |

## Firmaları çekecek özellikler
Bir firmanın program değiştirmesine neden olabilecek işler.

| No | Öneri | Ne yapar | Bugün | Kime | Büyüklük | Sıra |
| --- | --- | --- | --- | --- | --- | --- |
| Ö-26 | Gider takibi | Kira, elektrik, yakıt, yemek: kategori, tutar, ödendiği kasa. Ay sonunda gerçek kâr görünür. | Ayrı bir gider kaydı yok; alış ya da kasa çıkışı olarak giriliyor. | Hepsi | M | G-87: PR açık |
| Ö-27 | Üretim iş emri ve aşama takibi | Siparişten iş emri çıkar; üstünde QR olur. Usta telefonla okutup “kesim bitti, 120 çift” der. Sipariş hangi aşamada, kimde bekliyor görünür. | Sipariş durumu elle değişiyor; üretim adedi ürün bazında giriliyor. | Üç üretici tipi | L | Önce |
| Ö-28 | Banka ekstresini içe aktarma | Bankadan inen Excel yüklenir; program gelen havaleyi müşteriyle eşleştirir, siz onaylarsınız. Bankaya doğrudan bağlantı ikinci adım. | Banka hareketi elle giriliyor. | Hepsi | M | Önce |
| Ö-29 | Kartla ödeme bağlantısı | Fatura ve ekstre bağlantısında “Kartla öde”. Ödeme gelince tahsilat kendiliğinden işlenir. Ödeme kuruluşuyla sözleşme gerekir. | Ekstre bağlantısı var, ödeme yok. | Toptan satan | L | Sonra |
| Ö-30 | Muhasebeciye ay sonu dosyası | Tek düğme: ayın satış, alış, iade ve tahsilat listesi (Excel) ile e-Fatura dosyaları. İsterse muhasebeciye salt okunur kullanıcı. | Listeler tek tek indiriliyor. | Hepsi | M | G-88: PR açık |
| Ö-31 | Verimi taşı | Eski programdan ya da Excel’den cari, ürün, stok ve açılış bakiyesi tek ekrandan alınır; hatalı satır gösterilir. | Müşteri, ürün ve çek için ayrı ayrı Excel aktarımı var. | Program değiştiren | M | Önce |
| Ö-32 | Örnek verili deneme firması | Kayıt olmadan, hazır verili bir firmada gezilir. | Deneyen boş firmayla başlıyor. | Yeni gelen | M | Sonra |
| Ö-33 | Pazaryeri siparişleri | Trendyol, Hepsiburada, N11 siparişi satışa döner, stok eşitlenir. | Yok. | Al-sat, ayakkabı markası | L | İleride |
| Ö-34 | Birden çok firma, tek giriş | İki firması olan kişi çıkış yapmadan geçer. | Her firma için ayrı kullanıcı. | Grup firmaları, muhasebeci | M | İleride |

## Günlük işi azaltacak özellikler
Aynı bilgiyi ikinci kez yazdırmayan küçük yardımcılar.

| No | Öneri | Ne yapar | Bugün | Kime | Büyüklük | Sıra |
| --- | --- | --- | --- | --- | --- | --- |
| Ö-35 | Asgari stok ve sipariş önerisi | Ürüne “en az 200 çift” yazılır; altına inince uyarı ve tedarikçiye hazır sipariş listesi. | Yalnız eksiye düşen stok uyarılıyor. | Stok tutan herkes | M | Önce |
| Ö-36 | Geciken alacaklar listesi | Kim, kaç gün gecikti, ne kadar. Yanında hazır WhatsApp metni ve ekstre bağlantısı. | Hatırlatıcı ve ekstre gönderme var, müşteri müşteri yapılıyor. | Hepsi | S | G-85: dev'de |
| Ö-37 | Toplu işlem | Listeden seçilen satışlara tek seferde e-Fatura gönder, PDF indir, e-posta at. | Çeklerde toplu işlem var, satışlarda yok. | Çok fatura kesen | M | Sonra |
| Ö-38 | Toplu fiyat değişikliği | “Tüm tabanlara %8 zam” önizlemeyle uygulanır; eski fiyat saklanır. | Fiyat ürün ürün değişiyor. | Hepsi | S | G-86: PR açık |
| Ö-39 | Nakit akışı takvimi | Önümüzdeki 90 günün çek, vade ve maaşları; hangi hafta para eksik kalır. | Çek vadesi ve bakiye ayrı ekranlarda. | Firma sahibi | M | Sonra |
| Ö-40 | Parça başı ücret | Usta kaç çift yaptı, tutarı ne; hafta sonu personel hesabına işler. İş emriyle birlikte tam oturur. | Personelde maaş, avans ve mesai var. | Üreticiler | M | Sonra |
| Ö-41 | Depo: ikinci adım | Beden bazında depo stoğu, reçetenin hangi depodan düşeceği, transfer irsaliyesi. | Yeni depo sistemi toplam miktarla çalışıyor; reçete Ana Depo’dan düşüyor. | İkinci deposu olan | L | Sonra |
| Ö-42 | Verimi indir | Firmanın bütün kayıtları tek dosyada. Güven verir. | Liste liste indiriliyor. | Hepsi | S | Sonra |

## Kullanım kolaylığı
Ekran taramasında göze çarpan ve henüz yapılmayan işler.

| No | Öneri | Ne yapar | Bugün | Kime | Büyüklük | Sıra |
| --- | --- | --- | --- | --- | --- | --- |
| Ö-43 | Her yerden “+ Yeni” düğmesi | Satış, tahsilat, müşteri, ürün tek düğmede; hangi sayfada olursan ol. | Önce doğru sayfaya gitmek gerekiyor. | Yeni kullanıcı | S | G-84: dev'de |
| Ö-44 | Yanlışı geri alma | Silinen kayıt için 10 saniye “Geri al”; sonra 30 gün çöp kutusu. | Silmeden önce soruluyor, sonra dönüş yok. | Hepsi | M | Sonra |
| Ö-45 | Yazı alanlarının adları | Alana değil adına dokununca da seçilsin; ekran okuyucu adı okusun. Ayarlar’da 13 alanda eksik. | Etiketle alan bağlı değil. | Hepsi | S | Önce |
| Ö-46 | Ayarlar’ı bölmek | Firma, belge, bildirim, güvenlik sekmeleri. | Tek uzun sayfa. | Yönetici | S | Sonra |
| Ö-47 | Ürün sayfası önce görüntülensin | Fiyat ve stok okunur dursun, “Düzenle” ile açılsın. | Bazı alanlar hep düzenlemede; yanlışlıkla değişebilir. | Hepsi | S | Sonra |
| Ö-48 | Telefonda (web) özet kartları | Ekstre ve tedarikçi sayfasındaki büyük üç kart tek satıra insin; hareketler ilk ekranda görünsün. | Kartlar ilk ekranı dolduruyor. | Telefondan giren | S | Sonra |
| Ö-49 | Sayfa içi kısa yardım | Boş ekranda ve “?” düğmesinde 20–30 saniyelik görüntü: “Çek nasıl girilir”. | Yardım destek talebiyle. | Yeni kullanıcı | M | Sonra |
| Ö-50 | Büyük yazı seçeneği | Ayarlar’dan yazı ve düğmeler büyür. | Yok (tarayıcı yakınlaştırması kullanılıyor). | İleri yaştaki kullanıcı | S | İleride |
| Ö-51 | Hazır olmayan raporlar | 6 rapor ya yapılsın ya listeden kalksın. İlk yapılacak: ürün bazında kâr. | 8 rapordan 6’sı hazır değil. | Firma sahibi | M | Sonra |

## Rakipler
Arama sonuçlarından; sayfalar açılıp okunamadı. "Rastlanmadı" kesin yok demek değildir.

| Özellik | Kimde var | SoleCost |
| --- | --- | --- |
| Banka hesabını bağlama, eşleştirme | Paraşüt | Yok (Ö-28 ilk adım) |
| Kartla online tahsilat | Paraşüt (iyzico) | Yok (Ö-29) |
| Pazaryeri siparişi | Paraşüt | Yok (Ö-33) |
| Sesle fatura | Logo İşbaşı | Yok; öncelik değil |
| Numara dağılımı, reçeteden maliyet, fason | Aramada rastlanmadı | Var |
| Müşteri portalı ve firmadan firmaya sipariş | Aramada rastlanmadı | Var |
| Çek portföyü, kur takipli çek | Aramada rastlanmadı | Var |

## 1 Ocak 2027
Arama sonuçlarına göre e-Fatura kullanmayan küçük işletmelerde 3.000 TL sınırı kalkıyor, her tutarda elektronik fatura gerekiyor. Tebliğ metni okunamadı; duyurmadan önce mali müşavire ya da GİB'e teyit ettirilmeli.

## Kaynaklar
- [Paraşüt entegrasyonlar](https://www.parasut.com/entegrasyonlar)
- [Paraşüt banka entegrasyonu](https://www.parasut.com/banka-entegrasyonu)
- [Paraşüt online tahsilat](https://www.parasut.com/online-tahsilat-programi)
- [Logo İşbaşı incelemesi (Jibble)](https://www.jibble.io/tr/incelemeler/logo-isbasi)
- [KolayBi, App Store](https://apps.apple.com/app/id1613344055)
- [TÜRMOB, e-Arşiv 2026 duyurusu](https://www.turmob.org.tr/ekutuphane/Read/9208c1d3-f311-468d-9dd7-0d50a202bd6c)
- [Sözcü, e-Arşiv tebliği](https://www.sozcu.com.tr/e-arsiv-fatura-duzenleme-zorunluluguna-iliskin-teblig-resmi-gazete-de-p280159)
- [Paraşüt, e-Fatura ve e-Arşiv zorunluluğu](https://www.parasut.com/blog/e-fatura-ve-e-arsiv-zorunlulugu)
