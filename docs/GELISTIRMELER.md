# Yeni geliştirmeler

Mobil derleme sayacı: [DERLEME.md](DERLEME.md) (10 mobil işte bir derleme).

"Yeni geliştirme" olarak istenenler burada toplanır. Liste gözden geçirilip "başla" denince seçilen maddeler yapılır.
Durum: **Bekliyor** → **Yapılıyor** → **Tamamlandı** (PR linkiyle). Büyüklük: **S** (birkaç saat) · **M** (bir gün) · **L** (birkaç gün).

## Web'de bekleyenler

| No | Başlık | Web kapsamı | Büyüklük | Durum |
| --- | --- | --- | --- | --- |
| G-13 | Usta modunda müşteri adını göster / gizle | Kullanıcı formu seçeneği, sunucu müşteri adını gizler | S | Tamamlandı [#82](https://github.com/ozkulfurkan/taban/pull/82) |
| G-14 | İptal edilen siparişi kalıcı silme | "Kalıcı sil" ve "İptal edilenleri temizle" | S | Tamamlandı [#82](https://github.com/ozkulfurkan/taban/pull/82) |
| G-15 | Firma ağı ve firma kodu yalnız firma sahibinde | Sunucu yetkisi, menü ve alanları gizleme | S | Tamamlandı [#82](https://github.com/ozkulfurkan/taban/pull/82) |
| G-16 | Raporlar: Satış ve Alış raporu | Raporlar menüsü, kur tablosu, rapor ekranı, dışa aktarma, dashboard kartı ([plan](plans/raporlar-satis-alis.md)) | L | Tamamlandı [#83](https://github.com/ozkulfurkan/taban/pull/83) |
| G-17 | Siparişte gereken hammadde (kg) | Sipariş detayında Gerekli / Stok / Eksik, yeni siparişte tahmini kg, föyde hammadde | S | Tamamlandı [#85](https://github.com/ozkulfurkan/taban/pull/85) |
| G-19 | Hammaddeci maliyet hesaplayıcıda sabit hammadde satırları kaldırılsın | Tek boş satırla başlama, firmanın kendi geçmiş adlarından öneri | S | Tamamlandı [#86](https://github.com/ozkulfurkan/taban/pull/86) |
| G-20 | Belgelerin saati 00:00 kaydediliyor | Satış, alış, tahsilat/ödeme, çek, sevk fişi gerçek saatle; eski kayıtlara kayıt anının saati (SQL) | S | Tamamlandı [#87](https://github.com/ozkulfurkan/taban/pull/87) |
| G-21 | Numara bazında kısmi sevkiyat ve kalan sipariş | Sevkiyatta numara numara miktar, detayda Sipariş / Sevk / Kalan, "Kalanı kapat", portalda kalan, sevk fişinde numaralar | M | Tamamlandı [#88](https://github.com/ozkulfurkan/taban/pull/88) |
| G-22 | Hammaddeci hesaplayıcıda ondalıklı fiyat/miktar girilemiyor (hata) | Fiyat ve miktar kutularında "12,5" yazılabilsin; yeni ve kayıtlı hesaplama | S | Tamamlandı [#86](https://github.com/ozkulfurkan/taban/pull/86) |
| G-23 | Her kısmi sevkiyat ayrı satış olarak cariye | Sipariş ekranındaki sevkiyat sevk fişi açar, "Cari hesaba işle"; sevkiyat kartında cari durumu ve fiyat girişi; sevk fişinde numara numara giriş | M | Tamamlandı [#90](https://github.com/ozkulfurkan/taban/pull/90) |
| G-24 | Uçtan uca test raporu düzeltmeleri ([rapor](TEST-RAPORU-2026-12.md)) | PR-1 H-1..H-5; PR-2 H-6..H-12, H-13/14/16/18; öneriler B-5, B-1, B-7/8, B-11/12, B-3, B-4, B-10 | L | Tamamlandı: PR-1 [#92](https://github.com/ozkulfurkan/taban/pull/92), PR-2 [#93](https://github.com/ozkulfurkan/taban/pull/93), B-5 [#94](https://github.com/ozkulfurkan/taban/pull/94), B-1 [#95](https://github.com/ozkulfurkan/taban/pull/95), B-11/12 [#96](https://github.com/ozkulfurkan/taban/pull/96), B-4 [#97](https://github.com/ozkulfurkan/taban/pull/97), B-10 [#98](https://github.com/ozkulfurkan/taban/pull/98), B-3 [#99](https://github.com/ozkulfurkan/taban/pull/99), B-7/8 [#100](https://github.com/ozkulfurkan/taban/pull/100) |
| G-25 | Sevkiyat: fişte numara tablosu, kartta doğru kalan, listede kalan çift + kg | Sevk fişi numara/adet tablosu; sevkiyat kartında sevkten sonraki kalan; Gelen Siparişler'de Kalan sütunu (çift + kg) | S | [#101](https://github.com/ozkulfurkan/taban/pull/101) |
| G-26 | Sevk fişinde kalem rengi, satış detayında asorti | Fiş kalemi siparişin rengini taşır (formda düzenlenir, çıktıda "Ürün · Renk"); satışa numara dağılımı yazılır, detayda Numara/Çift tablosu | M | [#103](https://github.com/ozkulfurkan/taban/pull/103) tamamlandı |
| G-27 | Sipariş–sevk kolaylaştırma ([rapor](SIPARIS-SEVK-RAPORU-2026-12.md), [tasarım](https://claude.ai/artifact/ScZqzRoBVwB36P1h47GP9v)) | Seçilenler: **PR-1** ([#104](https://github.com/ozkulfurkan/taban/pull/104), birleşti) B-1 boş kutu = 0, B-3 cari varsayılan açık, B-4 sevk özeti, A-5 ürün zorunlu, E-1 düğme adları, A-6 eksik uyarısı, B-6 fazla/eksi uyarısı · **PR-2** A-1 ürün kartında Renkler (migration), A-3 son siparişi kopyala, A-4 çok kalemli sipariş, A-7 yarım form, A-8 kayıttan sonra sipariş, D-1/D-2/D-3 telefonda numara kartı ve altta sabit kaydet ([#105](https://github.com/ozkulfurkan/taban/pull/105), birleşti) · **PR-3** B-2 tek Sevk et yolu, B-5 sevkiyat silme, B-7 Eksik kapandı, E-2 firma içi onay kartı yok, F-1/E-3 durum çizgisi, B-8 aynı fişe ekle, D-4 ([#106](https://github.com/ozkulfurkan/taban/pull/106), birleşti) · **PR-4** C-1/C-2 fiş toplam/kalan + önizleme, F-2 termin uyarısı ([#107](https://github.com/ozkulfurkan/taban/pull/107), birleşti) | L | Tamamlandı (#104–#107 birleşti) |
| G-28 | e-Fatura / e-Arşiv / e-İrsaliye (n11faturam) | **PR-1** Ayarlar → E-Fatura Ayarları (4 sekme), şifreli entegratör bilgileri, mükellef sorgusu, sevk fişinde plaka/şoför ([#122](https://github.com/ozkulfurkan/taban/pull/122), birleşti) · **PR-2** satıştan e-Fatura/e-Arşiv gönderimi: formda seçenek, detayda e-Belge kartı (eksik listesi, durum, PDF, e-Arşiv iptali), gönderilmiş satışta kilit, iade referansı + GİB'deki resmi XML indirme ([#123](https://github.com/ozkulfurkan/taban/pull/123), birleşti) · **e-İrsaliye** (fiyatsız, düğmeyle gönderim; giden + gelen): sevk fişinden UBL DespatchAdvice gönderimi, kilit ve GİB onayıyla silme, satışa irsaliye no bağı ([#135](https://github.com/ozkulfurkan/taban/pull/135)) · sevk fişi e-İrsaliye kartı, yazdırma menüsü, listede durum ([#136](https://github.com/ozkulfurkan/taban/pull/136)) · Gelen e-Belgeler: İrsaliyeler sekmesi, PDF/XML, Kabul/Red ([#137](https://github.com/ozkulfurkan/taban/pull/137)) · mobil ([#138](https://github.com/ozkulfurkan/taban/pull/138)). Açık: Kabul/Red TemplateCode (n11faturam'a sorulacak, `EDESPATCH_TEMPLATE_CODE`), test ortamı adresi digitalplanet.com.tr'ye yönleniyor (gerçek test ortamında doğrulanmadı). Gerçek denemede teyit: e-Arşiv XML FileType, iade referansı | L | Tamamlandı (#122, #123, #135–#138) |
| G-32 | PDF'lerde SoleCost alt yazısı | Tüm paylaşılan PDF / yazdırma çıktılarının altında "Bu belge SoleCost ile hazırlandı · solecost.com" (e-Belge PDF'leri ve etiketler hariç; sevk fişinde yalnız tam fiş). **Sonra:** Pro üyeler ayarlardan kapatabilsin | S | Tamamlandı [#143](https://github.com/ozkulfurkan/taban/pull/143); Pro kapatma bekliyor |
| G-33 | e-Fatura türleri | Ticari fatura, istisna (%0, 3xx kodları), ihraç kayıtlı (701–703; KDV gösterilir, tahsil edilmez; GTİP 702’de), tevkifatlı (6xx, ödenecek = KDV dahil − tevkifat); kod seçilince yasal açıklama otomatik yazılır, faturada ve ayarlarda düzenlenebilir. **Sonra:** İhracat faturası (UBL-TR, IHRACAT senaryosu), n11faturam test hesabıyla doğrulama. Kodlar G-35'te GİB listesine göre düzeltildi | L | Production'da [#147](https://github.com/ozkulfurkan/taban/pull/147) (sürüm [#149](https://github.com/ozkulfurkan/taban/pull/149)); ihracat bekliyor |
| G-34 | Gelen e-irsaliye ↔ e-fatura | Gelen irsaliye detay sayfasında mal kabul (stok irsaliyeyle girer, İptal İrsaliyeler sekmesine döner, kayıt geri alınabilir); fatura kaydederken aynı tedarikçinin bağlanmamış irsaliye bildirimi ve açılır listeden seçim (XML atfı önceden seçili, miktar farkı uyarısı); stok iki kez girmez; alış detayından sonradan bağlama; tedarikçi ve müşteri detayında “Faturalaşmamış İrsaliyeler”; alış ve satış Yazdır → e-İrsaliye yazdır; mobilde e-İrsaliye PDF. **Sonra:** n11faturam test hesabıyla doğrulama | L | Production'da [#148](https://github.com/ozkulfurkan/taban/pull/148) (sürüm [#149](https://github.com/ozkulfurkan/taban/pull/149)) |
| G-35 | e-Fatura kodları GİB listesine göre | Tevkifat oranları KDVGUT'a çekildi (609 fason ayakkabı dikim 7/10; 601, 603, 612, 613, 615, 619, 620 düzeltildi), 650 çıkarıldı, 624–627 ve tam tevkifat 801–825 eklendi; istisna 324–344 (308 ve 339 YTB'ye ait, çıkarıldı), ihraç kayıtlı 704; KDV %0 satış/iade faturasına 351 kodu. Kaynak: GİB UBL-TR Kod Listeleri V1.43 | S | Production'da [#150](https://github.com/ozkulfurkan/taban/pull/150) (sürüm [#161](https://github.com/ozkulfurkan/taban/pull/161)) |
| G-36 | e-Belge numarası entegratördeki son numaradan | Sıradaki numara = en büyük(bu sistem, n11faturam'daki son, elle girilen son) + 1; e-Fatura, e-Arşiv ve e-İrsaliye için yılın gönderilen belgeleri entegratörden sorgulanır; entegratöre ulaşılamazsa gönderim durmaz; hata almış eski numaralı kayıt yeniden denenince yeni numara alır. Ayarlar → Entegratör → Belge Numaraları: son/sıradaki numara, elle giriş | S | Production'da [#151](https://github.com/ozkulfurkan/taban/pull/151) (sürüm [#161](https://github.com/ozkulfurkan/taban/pull/161)) |
| G-37 | Satıştan e-İrsaliye → e-Fatura tek akış | Satış detayında "e-İrsaliye kes" modalı (taşıma + eksik müşteri/firma bilgileri tek ekranda), ardından tek tıkla e-Fatura/e-Arşiv; irsaliyesiz e-Fatura uyarısı (önce irsaliye / irsaliye yerine geçer / irsaliyesiz), Ayarlar'dan kapatılabilir; sevk fişinde "Cariye işle ve e-Fatura gönder"; eksik bilgiler kartta yerinde kaydedilir; Test Modu'nda e-Fatura engellenir | M | Production'da [#152](https://github.com/ozkulfurkan/taban/pull/152) (sürüm [#161](https://github.com/ozkulfurkan/taban/pull/161)) |
| G-38 | Entegratör ayarları: biçim kısıtı yok, canlı/test servis adresleri | Firma kodu girildiği gibi saklanır (10 karakter/harf-rakam şartı kalktı, farklı entegratörler için); Gelişmiş bölümünde e-Fatura ve e-İrsaliye için canlı ve test servis adresi alanları (boşsa n11faturam varsayılanı); Test Modu e-Fatura/e-Arşiv'i de test adresine gönderir | S | Production'da [#153](https://github.com/ozkulfurkan/taban/pull/153), [#154](https://github.com/ozkulfurkan/taban/pull/154) (sürüm [#161](https://github.com/ozkulfurkan/taban/pull/161)) |
| G-39 | e-İrsaliye posta kodu (GİB şematronu) | Müşteri ve firmaya posta kodu alanı; e-İrsaliye teslimat adresine PostalZone yazılır; eksikse e-İrsaliye penceresinde ile göre önerilerek (ör. Ankara → 06000) sorulur ve müşteriye kaydedilir | S | Production'da [#155](https://github.com/ozkulfurkan/taban/pull/155) (sürüm [#161](https://github.com/ozkulfurkan/taban/pull/161)) |
| G-40 | e-İrsaliye / e-Belge eksik bilgileri pencerede | Sevk fişi e-İrsaliye kartı ve satış e-Belge kartı sadeleşti: eksik bilgi formu kartta açılmaz, yalnız "Gönderirken N bilgi istenecek" notu görünür; gönder düğmesi pencereyi açar, eksik müşteri/firma bilgileri, taşıma bilgileri ve onay orada tamamlanır | S | Production'da [#156](https://github.com/ozkulfurkan/taban/pull/156) (sürüm [#161](https://github.com/ozkulfurkan/taban/pull/161)) |
| G-41 | Satış detayında e-Belge menüsü | Satış başlığında "e-Belge" düğmesi: e-Fatura / e-Arşiv ve e-İrsaliye pencereleri; e-Fatura gönderimi (eksikler, irsaliye uyarısı, iade referansı, onay, sonuç) pencerede; kartlar yalnız belge gönderilmişken görünür. Sıradaki: tedarikçiye iade e-belgesi (migration'lı) | S | Production'da [#157](https://github.com/ozkulfurkan/taban/pull/157) (sürüm [#161](https://github.com/ozkulfurkan/taban/pull/161)) |
| G-42 | e-İrsaliye penceresi: taşıyıcı firma, dorse, fatura bilgisi | Satış detayında e-İrsaliye her durumda pencerede açılır (sevk fişinden açılmış satışta da). "Taşıyıcı firma ekle" ile firma adı (elle), vergi no, unvan, il/ilçe (XML CarrierParty); dorse plakası (DORSEPLAKA); önceden düzenlenen faturanın no/tarihi (AdditionalDocumentReference). Yeni plaka ve şoför listeye eklenir. Sıradaki: taşıyıcı firma listesi (kullanıcı verecek) | S | Production'da [#158](https://github.com/ozkulfurkan/taban/pull/158) (sürüm [#161](https://github.com/ozkulfurkan/taban/pull/161)) |
| G-43 | Tedarikçiye iade e-belgesi | Alış iadesi detayında "e-Belge" menüsü: iade faturası (alıcı tedarikçi, tip IADE, iade edilen fatura referansı; mükellefe e-Fatura, değilse e-Arşiv) ve e-İrsaliye (alıcı tedarikçi, taşıma bilgileri iadede saklanır). Tedarikçiye vergi dairesi, il, ilçe, posta kodu. e-Belgeli iade değiştirilemez ve silinemez | M | Production'da [#159](https://github.com/ozkulfurkan/taban/pull/159) (sürüm [#161](https://github.com/ozkulfurkan/taban/pull/161)) |
| G-44 | Fatura tipi ve senaryo e-Fatura penceresinde | Satış formundaki e-belge kutusu kaldırıldı. e-Belge → e-Fatura penceresinde: kur bilgisi (dövizli satışta, gözüksün/gözükmesin, düzenlenebilir), fatura tipi (e-Fatura: Satış/İstisna/İhraç kayıtlı/Tevkifat; e-Arşiv: ihraç kayıtlı yok), kodlar, KDV oranı, toplam değişirse uyarı; e-Fatura'da Gönder ▾ Temel/Ticari, e-Arşiv'de tek düğme. Seçilen tip satışa yazılır (KDV, toplam, cari bakiye güncellenir). Ayar: "Satış kaydedilince e-Fatura penceresi açılsın" | S | Production'da [#160](https://github.com/ozkulfurkan/taban/pull/160) (sürüm [#161](https://github.com/ozkulfurkan/taban/pull/161)) |
| G-45 | Uyumsoft entegratörü (giden belgeler) | Ayarlar → E-Fatura Ayarları'nda entegratör seçimi (n11faturam / Uyumsoft). Uyumsoft ile e-Fatura, e-Arşiv, e-İrsaliye gönderimi, mükellef sorgusu, durum, PDF/XML, e-Arşiv iptali, son numara. Gelen e-fatura ve e-irsaliyeler: liste, PDF/XML, kabul/red. Test ortamında doğrulandı | M | Production'da [#162](https://github.com/ozkulfurkan/taban/pull/162), [#164](https://github.com/ozkulfurkan/taban/pull/164) (sürüm [#163](https://github.com/ozkulfurkan/taban/pull/163), [#165](https://github.com/ozkulfurkan/taban/pull/165)) |
| G-46 | TCKN'li alıcıya e-Fatura şematron düzeltmesi (n11faturam) | TCKN'li müşteriye e-Fatura kesilirken "TCKN ise cac:Person bulunmalıdır" hatası. TCKN tarafta PartyName yazılmıyor, yalnız ad/soyad (Person). Test ortamında doğrulandı | S | Production'da [#166](https://github.com/ozkulfurkan/taban/pull/166) (acil düzeltme; dev'e [#167](https://github.com/ozkulfurkan/taban/pull/167)) |
| G-47 | e-Belge açıklamasında tutar yazıyla | e-Fatura / e-Arşiv açıklamasının ilk satırı ödenecek tutar yazıyla: "YALNIZ DörtYüzSeksenDörtBinOnSekizTL,DoksanSekizKr." (n11faturam ve Uyumsoft). Test ortamında doğrulandı | S | Production'da [#168](https://github.com/ozkulfurkan/taban/pull/168) (sürüm [#169](https://github.com/ozkulfurkan/taban/pull/169)) |
| G-48 | 0 tutarlı alış ve satış | Gelen e-faturada "Fatura tutarı 0; alış oluşturulamaz" ve alış formunda "Alış toplamı 0 olamaz" şartları kaldırıldı (web, API, mobil). Satışta 0 tutar zaten serbestti, testle kilitlendi | S | Production'da [#170](https://github.com/ozkulfurkan/taban/pull/170) (sürüm [#175](https://github.com/ozkulfurkan/taban/pull/175)) |
| G-49 | Yurt dışı müşteri ve ülke | Müşteri kartında "Yurt dışı müşteri (ihracat)" ve ülke (web + mobil); yabancıda vergi no / posta kodu serbest, vergi dairesi yok. e-Belgede alıcı VKN 2222222222, mükellef sorgusu yok (e-Arşiv), UBL'de ülke kodu. Sevk fişi / irsaliye çıktısında şehir / ülke ve "Tax No". Sonraki adım: e-Fatura İHRACAT senaryosu (PR-2) | M | production'da [#181](https://github.com/ozkulfurkan/taban/pull/181) |
| G-50 | e-Fatura İHRACAT senaryosu | Yabancı müşteride e-Fatura penceresinde İhracat (varsayılan) / e-Arşiv seçimi. İhracatta Gümrük'e e-Fatura (IHRACAT, ISTISNA 301), alıcı BuyerCustomerParty, kalemde Incoterms, GTİP, kap ve taşıma şekli. n11faturam'a UBL olarak gider. Satış detayında "Teslim" satırı (web + mobil) | M | production'da [#181](https://github.com/ozkulfurkan/taban/pull/181) |
| G-51 | Gelen döviz e-Faturası TL tedarikçiye | USD/EUR gelen e-Fatura, TL çalışan tedarikçiye "Ödenecek Tutar (TL)" ile TRY alış olarak kaydedilir (kur faturanın XML'inden, yoksa TCMB). Kalem eşleştirmede fiyatlar TL'ye çevrilir; "elle gir, Yok say" engeli kalktı | S | production'da [#181](https://github.com/ozkulfurkan/taban/pull/181) |
| G-52 | e-Belge taslakta uyarısı | n11faturam'da hesap elle imza tipindeyse irsaliye/fatura taslakta kalır (25/37/41/43). Uygulamada "Gönderildi" yerine "entegratör portalında imza/onay bekliyor" uyarısı. Asıl çözüm n11'de: entegrasyon tipinin otomatik gönderime alınması ve portaldaki StandartZip hatasının giderilmesi (talep metni kullanıcıya verildi) | S | İptal: belgeler taslağa düşmüyor, n11'de yapılacak bir şey yok; uyarı dev'den geri alındı ([#185](https://github.com/ozkulfurkan/taban/pull/185)) |
| G-53 | İade faturası kalemleri ekstrede | Detaylı müşteri ekstresinde iade faturasının kalemleri görünmüyordu; artık "İade" satırının altında listeleniyor (web, paylaşılan link, PDF/Excel, mobil). Bakiye değişmez | S | Production'da [#186](https://github.com/ozkulfurkan/taban/pull/186) (sürüm [#197](https://github.com/ozkulfurkan/taban/pull/197)) |
| G-54 | Tahsilat / tediye / çek iade makbuzu | Resmi belge niteliğinde makbuzlar: tür ve yıla göre atlamasız numara (TM-/TD-/CI-2026-000001), firma-cari-satırlar kesildiği anki haliyle saklanır, makbuz silinmez/düzenlenmez, nedeniyle iptal edilir (İPTAL damgası). A4 asıl + suret; çek bordrosu, yazıyla tutar, teslim eden/alan imza-kaşe. Toplu tahsilat (Çek Portföyü bekleyen liste, seçim çubuğu, müşteri sayfası; nakit/havale dahil), tediye (tedarikçi sayfası). Çek iadesi: müşteriye geri verme / tedarikçiden geri alma, cariye Borç Fişi, çek "İade edildi" (ciro edilen portföye döner). Makbuzlu ödeme/çek makbuz iptal edilmeden silinemez. Makbuzlar sayfası | L | Production'da [#187](https://github.com/ozkulfurkan/taban/pull/187) (sürüm [#197](https://github.com/ozkulfurkan/taban/pull/197)) |
| G-55 | Mobilde makbuz kesme | Mobil uygulamadan tahsilat / tediye makbuzu kesme ve çek iadesi (web'deki G-54 akışı) | M | Production'da [#194](https://github.com/ozkulfurkan/taban/pull/194) (makbuz kesme, paylaşma, silme; çek iadesi mobilde yok), mobil derleme bekliyor (sürüm [#197](https://github.com/ozkulfurkan/taban/pull/197)) |
| G-56 | Son aldığı ürünler üstte | Sipariş ve satış faturasında müşteri seçilince ürün aramasında son 12 ayda aldığı ürünler üstte, son alış tarihiyle (web + mobil) | S | Production'da [#188](https://github.com/ozkulfurkan/taban/pull/188) (sürüm [#197](https://github.com/ozkulfurkan/taban/pull/197)) |
| G-57 | Satış kopyalama | Satış detayında Kopyala: aynı cariye / farklı cariye. Farklı para biriminde fiyatlar kurla çevrilir, özel fiyat varsa uygulanır; bilgi notu gösterilir (web + mobil). Mobil kopyalamada asorti taşınmaz | S | Production'da [#188](https://github.com/ozkulfurkan/taban/pull/188) (sürüm [#197](https://github.com/ozkulfurkan/taban/pull/197)) |
| G-58 | Risk limiti | Müşteriye risk limiti; risk = açık bakiye + tahsil edilmemiş çekler (portföy/bankada). Sipariş ve satışta aşımda uyarı (engellemez, kayıtta bir kez onay), müşteri sayfasında risk çubuğu, listede "Limit aşıldı" rozeti (web + mobil) | M | Production'da [#188](https://github.com/ozkulfurkan/taban/pull/188) (sürüm [#197](https://github.com/ozkulfurkan/taban/pull/197)) |
| G-59 | Ödeme hatırlatıcıları | Cari için tarihli hatırlatıcı (tutar, not, atanan kullanıcı). Ana sayfa / mobil Panel ve cari sayfalarında; o gün 10:00'da atanan (yoksa giren) kişiye bildirim, günlük özette de yer alır. Sahip/yönetici tümünü görür | M | Production'da [#188](https://github.com/ozkulfurkan/taban/pull/188) (sürüm [#197](https://github.com/ozkulfurkan/taban/pull/197)) |
| G-60 | Ana sayfada eksi stok uyarısı kaldırıldı | Eksiye düşmüş stok kutusu web ana sayfadan ve mobil Panel'den kaldırıldı | S | Production'da [#188](https://github.com/ozkulfurkan/taban/pull/188) (sürüm [#197](https://github.com/ozkulfurkan/taban/pull/197)) |
| G-61 | Makbuz iptal / yeniden kes, çek düzenleme | Çek iade makbuzu iptalinde iade geri alınır (borç fişi silinir, çek eski yerine döner); "İptal et ve yeniden kes"; cari sayfalarında makbuz listesi; çıktıda ASIL/SURET ve SoleCost yazısı yok. Çekte vade, no, banka, tutar… düzenlenir; bağlı ödeme ve kasa birlikte düzelir. Tahsilat Al / Ödeme Yap açılır menü, "Diğer" kalktı (web) | M | Production'da [#189](https://github.com/ozkulfurkan/taban/pull/189) (sürüm [#197](https://github.com/ozkulfurkan/taban/pull/197)) |
| G-62 | Cari ödemeler: çek vadesi ve iadesi, tümünü gör | Makbuz her sayfada tek nüsha, alt "Düzenleyen" satırı yok. Ödemeler tablosunda çek vadesi; çek satırında Düzenle / Sil / İade et (çek iade makbuzu). Ödemeler ve alımlar için "Tümünü gör" sayfaları, cari sayfasına dön; tüm ödemeler sayfasında carinin makbuzları; "Tüm makbuzlar" yalnız o cari. Müşteri ve tedarikçi (web) | M | Production'da [#190](https://github.com/ozkulfurkan/taban/pull/190) (sürüm [#197](https://github.com/ozkulfurkan/taban/pull/197)) |
| G-63 | Makbuz silme, cari Makbuzlar sayfası, çek iadesi | Makbuz "İptal" yerine "Sil" (listede görünmez; çek iadesi geri alınır). Çek iadesinde Borç Fişi yok: müşteri çeki / tedarikçi ödemesi silinir, bakiye güncellenir. Cari detayında makbuz kartı yok; "Makbuzlar" butonu: bekleyenler (makbuz kes), kesilenler, tüm ödemeler, tarih süzgeci. Çıktıda boş sayfa düzeltildi (web) | M | Production'da [#191](https://github.com/ozkulfurkan/taban/pull/191) (sürüm [#197](https://github.com/ozkulfurkan/taban/pull/197)) |
| G-64 | Mobilde makbuz PDF paylaşma, "Makbuz da kes", sade çıktı, mobil makbuzlar | Makbuz mobilde PDF olarak paylaşılır (WhatsApp, e-posta…); link paylaşımı istenmedi, [#195](https://github.com/ozkulfurkan/taban/pull/195) ile kaldırıldı. Tahsilat / ödeme ve çek pencerelerinde "Makbuz da kes". Hepsi çekse Tür sütunu yok; devam sayfasında belge no ve sayfa numarası. Mobilde cari → Makbuzlar ekranı | M | Production'da [#194](https://github.com/ozkulfurkan/taban/pull/194), [#195](https://github.com/ozkulfurkan/taban/pull/195) (sürüm [#197](https://github.com/ozkulfurkan/taban/pull/197)) |
| G-65 | Faturada temiz banka bilgisi; ekstre, fatura ve e-İrsaliyeyi e-postayla gönderme | e-Fatura / e-Arşiv altında banka bilgisi ham JSON yerine her hesap için "Banka · IBAN · Alıcı" satırı. Ekstre (müşteri, tedarikçi), satış faturası ve kesilmiş e-İrsaliye carinin kayıtlı e-posta adresine PDF eki olarak gider (web + mobil); e-Belgede entegratörün resmi PDF'i. E-postada belge özeti ve SoleCost tanıtım kartı. Salt okuma gönderemez, firma başına 15 dakikada 20 gönderim | M | Production'da [#196](https://github.com/ozkulfurkan/taban/pull/196) (sürüm [#197](https://github.com/ozkulfurkan/taban/pull/197)) |
| G-66 | Yeni destek talebinde e-posta bildirimi | Destek Yönetimi'nde bildirim adresleri (birden çok; ilki Kime, diğerleri CC). Yeni talepte talep no, öncelik, firma, kullanıcı, açıklama ve "Talebi aç" bağlantısıyla e-posta; ekran görüntüsü ekte, yanıt talebi açana. Yeni PlatformSetting tablosu | S | Production'da [#198](https://github.com/ozkulfurkan/taban/pull/198) (sürüm [#202](https://github.com/ozkulfurkan/taban/pull/202)) |
| G-67 | Kurtarma planı (Vercel / Neon çökerse) | Render'da askıda bekleyen yedek sunucu (Dockerfile, render.yaml, zamanlanmış işler), /api/health sağlık ucu, imajın haftalık CI derlemesi, günde 4 veritabanı yedeği (en çok ~6 saat kayıp), docs/KURTARMA.md runbook'ları. Kullanıcı hazırlığı: DNS TTL 300, UptimeRobot, Render kurulumu ve tatbikat, gizli bilgiler şifre yöneticisinde | M | Production'da [#199](https://github.com/ozkulfurkan/taban/pull/199) (sürüm [#202](https://github.com/ozkulfurkan/taban/pull/202)) |
| G-68 | Ekstrede renkli satırlar | Hareket türüne göre satır boyu renk (Satış mavi, Alış mor, Tahsilat/Çek yeşil, Ödeme turuncu, İade kırmızı, Fiş sarı), sol şerit, rozet ve renk açıklaması; müşteri, tedarikçi, paylaşılan ve mobil ekstre | S | Production'da [#200](https://github.com/ozkulfurkan/taban/pull/200) (sürüm [#202](https://github.com/ozkulfurkan/taban/pull/202)) |
| G-69 | Kur takipli çek | Çek alırken kur takipli işareti, döviz (USD/EUR) ve alış kuru; portföyde durumdan bağımsız "Kur Takipli" sekmesi (döviz karşılığı, bugünkü kurla fark, özet), diğer sekmelerde rozet; mobilde ekleme ve sekme. Migration: Cek.kurTakip/kurDoviz/kurAlisKuru | M | Production'da [#200](https://github.com/ozkulfurkan/taban/pull/200) (sürüm [#202](https://github.com/ozkulfurkan/taban/pull/202)) |
| G-70 | Hammaddeci maliyet hesabında vade farkı | Aylık vade farkı (%) ve vade (ay); çarpan = 1 + oran × ay (%4 × 6 ay → 1,24), vadeli kg maliyeti (TL/USD), listede vadeli USD maliyeti; hesap lib/material-calc.ts'te tek yerde. Migration: MaterialCalculation.vadeOrani/vadeAy | S | Production'da [#201](https://github.com/ozkulfurkan/taban/pull/201) (sürüm [#202](https://github.com/ozkulfurkan/taban/pull/202)) |
| G-71 | Maliyet hesaplama yenilendi, mobilde de var | Tabancıda /maliyet (canlı çift maliyeti, marj ↔ fiyat, tek kayıtla ürün kartı), hammaddecide tek form ve adsız satır uyarısı; mobilde iki firma tipi için Maliyet Hesaplama; animasyonlu taban / kazan görseli. Migration yok | L | Production'da [#203](https://github.com/ozkulfurkan/taban/pull/203) (sürüm [#206](https://github.com/ozkulfurkan/taban/pull/206)) |
| G-72 | Mobil ana sayfa sadeleşti | Kutucuklar Ticari / Finans / Ürün ve üretim başlıklarında (19 → 14); Gelen e-Faturalar Alışlar'da, Katalog Ürünler'de, Firma Ağı Ayarlar'da, İadeler sekmede. Migration yok | S | Production'da [#204](https://github.com/ozkulfurkan/taban/pull/204) (sürüm [#206](https://github.com/ozkulfurkan/taban/pull/206)) |
| G-73 | Mobil cari ekranı sadeleşti | 12 düğme yerine 4 ana düğme; gerisi sağ üstteki ☰ gruplu menüde. İletişim bölümü kalktı (Düzenle'de). Durum çubuğu telefon koyu temadayken okunur. Migration yok | S | Production'da [#207](https://github.com/ozkulfurkan/taban/pull/207), [#209](https://github.com/ozkulfurkan/taban/pull/209) (sürüm [#211](https://github.com/ozkulfurkan/taban/pull/211)) |
| G-74 | Animasyonlu açılış | Yürüyen SOLE / COST ayakkabıları S ve C izi bırakır, ayakkabı biçiminde pencereyle ana sayfa açılır; günün ilk açılışında tam, sonra kısa. `react-native-svg` eklendi. Migration yok | M | Production'da [#208](https://github.com/ozkulfurkan/taban/pull/208) (sürüm [#211](https://github.com/ozkulfurkan/taban/pull/211)) |
| G-75 | Mobil siparişten çıkılamıyor (hata) | Sepette ürün varken geri çıkınca "Taslak saklandı" penceresi Tamam'a basınca yeniden açılıyordu. Artık tek dokunuşla çıkar, kısa bildirim görünür. 1.0.8 mağaza sürümünde de var. Migration yok | S | Production'da [#212](https://github.com/ozkulfurkan/taban/pull/212) (sürüm [#215](https://github.com/ozkulfurkan/taban/pull/215)) |
| G-76 | Proforma fatura | Yeni satışta Satış / Proforma seçimi; bakiyeye ve stoğa yansımaz, "Satışa çevir" ile yansır. A4 PDF Türkçe / İngilizce, e-posta, Proformalar sekmesi. Migration: `20261231000001_proforma` (yeni tablo) | L | Production'da [#213](https://github.com/ozkulfurkan/taban/pull/213), [#214](https://github.com/ozkulfurkan/taban/pull/214) (sürüm [#215](https://github.com/ozkulfurkan/taban/pull/215)) |
| G-77 | Yan menü sadeleştirme (web) | Açılır gruplar: Satış, Alış, Ürün ve Üretim, Finans, Ayarlar; dar menüde yan pencere. Ana sayfadaki "Başlarken" kutusu kaldırıldı. Migration yok | M | Production'da [#216](https://github.com/ozkulfurkan/taban/pull/216) (sürüm [#234](https://github.com/ozkulfurkan/taban/pull/234)) |
| G-78a | Firma tipleri ve birimler | Kayıtta ve Ayarlar'da 5 firma tipi (taban, hammaddeci, ayakkabı, genel üretim, alım-satım). 22 birim ürün eklerken seçilir, e-Faturaya doğru birim kodu gider. Migration: `20270101000001_firma_tipleri` (yalnız ekleme) | L | Production'da [#217](https://github.com/ozkulfurkan/taban/pull/217) (sürüm [#234](https://github.com/ozkulfurkan/taban/pull/234)) |
| G-78b | Genel reçete | Kg dışındaki hammaddeler kendi biriminde (2 metre, 7 adet); taban üreticisi aynı. Hammadde hesabı tek dosyada; satış silmede stok geri alma düzeltmesi. Migration yok | L | Production'da [#218](https://github.com/ozkulfurkan/taban/pull/218) (sürüm [#234](https://github.com/ozkulfurkan/taban/pull/234)) |
| G-78c | Beden, hizmet kalemi, sipariş aşamaları | İsteğe bağlı beden (S, M, L), stoksuz hizmet kalemi, firma tipine göre aşama adları | L | Production'da [#219](https://github.com/ozkulfurkan/taban/pull/219) (sürüm [#234](https://github.com/ozkulfurkan/taban/pull/234)) |
| G-78d | Metinler ve tanıtım sayfası | Her işletmeye seslenen metinler (TR + EN), tanıtım ve giriş sayfası | M | Production'da [#220](https://github.com/ozkulfurkan/taban/pull/220) (sürüm [#234](https://github.com/ozkulfurkan/taban/pull/234)) |
| G-78e | Mobil uyarlama | Aynı profil mobilde; sürüm 1.0.10 | L | Production'da [#221](https://github.com/ozkulfurkan/taban/pull/221) (sürüm [#234](https://github.com/ozkulfurkan/taban/pull/234); iOS 1.0.10 derlemesinde) |
| G-79a | Kayıttan sonra detay sayfası | Satış, alış, iade, hammadde, personel, fasoncu, fason ve portal siparişi kendi detayını açar; "kaydedildi" kutusu; reddedilen kayıtta mesaj. Migration yok | M | Production'da [#222](https://github.com/ozkulfurkan/taban/pull/222) (sürüm [#234](https://github.com/ozkulfurkan/taban/pull/234)) |
| G-79b | Beş firma tipiyle deneme: bulunan hatalar | Hammadde ekstresi, iadede stok düşümü, son alış fiyatı, ilk gün kuru, muhasebe açılış sayfası, metinler. Öneriler: `docs/KULLANILABILIRLIK.md`. Migration yok | M | Production'da [#223](https://github.com/ozkulfurkan/taban/pull/223) (sürüm [#234](https://github.com/ozkulfurkan/taban/pull/234)) |
| G-80a | Ekran sadeleştirme (Ö-3, 4, 10–16) | İlk adımlar kartı, satış detayında "Diğer" menüsü, ilk formda beden, tek sözcük "Satış", telefonda kartlar, "Kısmen sevk edildi". Migration yok | M | Production'da [#224](https://github.com/ozkulfurkan/taban/pull/224) (sürüm [#234](https://github.com/ozkulfurkan/taban/pull/234)) |
| G-80b | Satış ve ekstre PDF'i (Ö-1) | Proforma tasarımında; firma adı, logo, birim. Migration yok | M | Production'da [#225](https://github.com/ozkulfurkan/taban/pull/225) (sürüm [#234](https://github.com/ozkulfurkan/taban/pull/234)) |
| G-80c | Peşin tahsilat, "Kaydet ve yeni", Teklif → proforma (Ö-5, Ö-17) | Tahsilat satışla aynı işlemde yazılır. Migration yok | M | Production'da [#226](https://github.com/ozkulfurkan/taban/pull/226) (sürüm [#234](https://github.com/ozkulfurkan/taban/pull/234)) |
| G-80d | Üretimden stok girişi, fasonda ondalık ve hammadde seçimi (Ö-2, Ö-9) | Hammadde satışta (varsayılan) ya da üretimde düşer. **Migration:** `20270102000001_uretim_cevrim_beden_tekrar` | L | Production'da [#227](https://github.com/ozkulfurkan/taban/pull/227) (sürüm [#234](https://github.com/ozkulfurkan/taban/pull/234)) |
| G-80e | Birim çevrimi, beden bazında stok, tekrarlayan satış (Ö-6, 7, 8) | Taban ve hammaddecide görünmez. SQL G-80d ile gelir | L | Production'da [#228](https://github.com/ozkulfurkan/taban/pull/228) (sürüm [#234](https://github.com/ozkulfurkan/taban/pull/234)) |
| G-81a | Satış ve alış detayı sadeleşti | Üstte asıl düğmeler, kalanı "Diğer" menüsünde; e-Faturadan gelen kalemler ana tabloda; alış PDF'i kalemleri listeler. Migration yok | M | Production'da [#229](https://github.com/ozkulfurkan/taban/pull/229) (sürüm [#234](https://github.com/ozkulfurkan/taban/pull/234)) |
| G-81b | Ekran turu | Cari, ürün, hammadde ve yeni belge ekranlarında tek asıl düğme; seyrek alanlar kapalı başlar. Migration yok | M | Production'da [#229](https://github.com/ozkulfurkan/taban/pull/229) (sürüm [#234](https://github.com/ozkulfurkan/taban/pull/234)) |
| G-81c | Depo sistemi | Ana Depo varsayılan; ek depo açılınca alış, satış, iade ve üretimde depo seçimi; depolar arası taşıma, giren ve çıkanlar. **Migration:** `20270103000001_depolar` | L | Production'da [#230](https://github.com/ozkulfurkan/taban/pull/230) (sürüm [#234](https://github.com/ozkulfurkan/taban/pull/234)) |
| G-81d | Neon'da geri gelen dallar | Vercel yalnız `main` ve `dev`'i yayınlar | S | Production'da [#229](https://github.com/ozkulfurkan/taban/pull/229) (sürüm [#234](https://github.com/ozkulfurkan/taban/pull/234)) |
| G-83 | Telefonda kesilen tablolar, boş ekranlar, Türkçe hata iletileri | Ödemeler ve Sevkiyat kart görünümü, portal bağlantısı portal girişine gider. Migration yok | M | Production'da [#232](https://github.com/ozkulfurkan/taban/pull/232) (sürüm [#234](https://github.com/ozkulfurkan/taban/pull/234)) |
| G-84 | "+ Yeni" düğmesi, kayıtta WhatsApp ve Yazdır (Ö-43, Ö-23) | Üst çubukta ve telefonda tek düğme; Kaydedildi ekranında gönderme ve yazdırma. Migration yok | S | production'da [#235](https://github.com/ozkulfurkan/taban/pull/235) (sürüm [#243](https://github.com/ozkulfurkan/taban/pull/243)) |
| G-85 | Geciken alacaklar (Ö-36) | Kim, kaç gün, ne kadar; vadesi girilmemişler ayrı; WhatsApp metni ve ekstre bağlantısı. Migration yok | S | production'da [#236](https://github.com/ozkulfurkan/taban/pull/236) (sürüm [#243](https://github.com/ozkulfurkan/taban/pull/243)) |
| G-86 | Toplu fiyat değişikliği (Ö-38) | Yüzde ya da tutar, önizleme, geçmiş ve geri al; yalnız web. **Migration:** `20270104000001_toplu_fiyat` | M | production'da [#237](https://github.com/ozkulfurkan/taban/pull/237) (sürüm [#243](https://github.com/ozkulfurkan/taban/pull/243)) |
| G-87 | Giderler ve aylık kâr (Ö-26) | Kasadan çıkan gider ve kategorisi; aylık kâr raporu (rapor yalnız web). **Migration:** `20270105000001_giderler` | M | production'da [#238](https://github.com/ozkulfurkan/taban/pull/238) (sürüm [#243](https://github.com/ozkulfurkan/taban/pull/243)) |
| G-88 | Muhasebeciye ay sonu dosyası (Ö-30) | Tek ZIP: Excel ve e-Fatura / e-Arşiv dosyaları; "Muhasebeci (salt okunur)" kullanıcısı; yalnız web. Migration yok | M | production'da [#239](https://github.com/ozkulfurkan/taban/pull/239) (sürüm [#243](https://github.com/ozkulfurkan/taban/pull/243)) |
| G-89 | Müşteri satış ve kârlılığı raporu | Müşteri başına satış, önceki döneme göre değişim, almayı bırakanlar, brüt kâr; Excel; yalnız web. Migration yok | M | production'da [#240](https://github.com/ozkulfurkan/taban/pull/240) (sürüm [#243](https://github.com/ozkulfurkan/taban/pull/243)) |
| G-90 | Yeni entegratörler: Nilvera, NES, İzibiz, QNB eSolutions, EDM | Entegratör Bilgileri'nden seçilir. İzibiz test ortamında gerçek gönderimle denendi; diğer dördü belgelere göre yazıldı, **gerçek hesapla denenmedi**. Yanıtı portaldan verilenler: e-İrsaliye (NES, QNB, EDM), e-Fatura (EDM). QNB son numarayı bildirmez. Eklenemeyenler: eLogo, Turkcell e-Şirket, Mysoft, Sovos (açık belge yok), İşNet (sabit IP), Trendyol e-Faturam (IP izni). Migration yok | L | production'da [#241](https://github.com/ozkulfurkan/taban/pull/241) (sürüm [#243](https://github.com/ozkulfurkan/taban/pull/243)) |
| G-91 | Yönetim panelinden firma silme | "Kullanıcı Gözünden Gör" yanında Sil; firma adı yazılarak onaylanır, tüm veri tek işlemde kalıcı silinir. Süresi dolan hesap silmede numune / sevk fişi / yazdırma ayarı hatası giderildi. Migration yok | M | production'da [#242](https://github.com/ozkulfurkan/taban/pull/242) (sürüm [#243](https://github.com/ozkulfurkan/taban/pull/243)) |
| G-92 | Açılan satırda KDV başlığı ve toplamlar; Safari sekme simgesi | Kalem tutarı KDV hariçken "KDV Dahil" yazıyordu; ara toplam, KDV ve genel toplam eklendi (müşteri, tedarikçi, Satışlar, Alışlar). `favicon.ico` ve Apple simgesi eklendi. Migration yok | S | production'da [#244](https://github.com/ozkulfurkan/taban/pull/244) (sürüm [#243](https://github.com/ozkulfurkan/taban/pull/243)) |
| G-93 | Barkod yazdır her zaman görünür; hammaddecide Hammaddeler menüsü | Düzenlerken de basılır, form silinmez. Düzenlerken eklenen stoğun Kaydet ile geri alınması düzeltildi. Migration yok | S | production'da [#245](https://github.com/ozkulfurkan/taban/pull/245) (sürüm [#243](https://github.com/ozkulfurkan/taban/pull/243)) |
| G-94 | Ekstre linki sade açılır; ekstrede devreden bakiye | Linkte bakiye, satışlar, iadeler, ödemeler; ayrıntılı ekstre düğmede. Aralıktan önceki hareketler "Devreden bakiye" satırında. SQL yok | M | production'da [#246](https://github.com/ozkulfurkan/taban/pull/246) (sürüm [#243](https://github.com/ozkulfurkan/taban/pull/243)) |

## Mobilde bekleyenler

### Yapılacaklar

| No | Başlık | Mobil kapsamı | Büyüklük | Durum |
| --- | --- | --- | --- | --- |
| G-1 | Dil seçimi (Türkçe / İngilizce) | Çeviri altyapısı, Ayarlar → Uygulama dili. 1. aşama: giriş, ana sayfa, ayarlar, müşteri portalı. **Kalan:** diğer firma ekranları | L | 1. aşama Production'da [#233](https://github.com/ozkulfurkan/taban/pull/233) (sürüm [#234](https://github.com/ozkulfurkan/taban/pull/234); iOS 1.0.10 derlemesinde) |
| G-7 | Koli etiketi, 2. aşama | Ürün ve siparişten koli etiketi (yazdırma, PDF), kamerayla barkod okutma | M | Production'da [#233](https://github.com/ozkulfurkan/taban/pull/233) (sürüm [#234](https://github.com/ozkulfurkan/taban/pull/234); iOS 1.0.10 derlemesinde) |
| G-8 | Müşteri portalı geliştirmeleri | İptal/talep, mesajlaşma, fiyat, irsaliye PDF, kısmi sevk | L | Production'da [#233](https://github.com/ozkulfurkan/taban/pull/233) (sürüm [#234](https://github.com/ozkulfurkan/taban/pull/234); iOS 1.0.10 derlemesinde) |
| G-16 | Raporlar: Satış ve Alış | Raporlar → Satış ve Alış ekranı, PDF paylaşma | M | Production'da [#233](https://github.com/ozkulfurkan/taban/pull/233) (sürüm [#234](https://github.com/ozkulfurkan/taban/pull/234); iOS 1.0.10 derlemesinde) |

### Birleşti, mobil derleme bekliyor

> **15.12.2026:** "iOS 1.0.4 ile TestFlight'a gönderildi" yazan satırlar 1.0.4 (yapı 25) derlemesinde; "sonraki Expo derlemesi" yazanlar henüz derlenmedi.
>
> **13.12.2026:** bu tablodaki (o tarihteki) işlerin hepsi sürüm **1.0.3** derlemesine girdi. iOS: EAS b85f4c91, TestFlight'a otomatik gönderim. Android: EAS aa19e23f, AAB üretildi; Google Play'e ilk yükleme elle yapılacak. Mağazada onaylanınca satırlar "Tamamlandı"ya taşınır.

| No | Başlık | Mobil kapsamı | Büyüklük | Durum |
| --- | --- | --- | --- | --- |
| M-H1 | Mobil ekran hataları (5 madde): sipariş geri çıkışı, müşteri arama kutusu, alt pencere karartması, Link Gönder paylaşımı, Ödemeler'de çekler | PR #112 birleşti; 8 Aralık Expo derlemesine girecek | S | Birleşti; iOS 1.0.2 derlemesi 12 Aralık başlatıldı (EAS c421445a, TestFlight'a otomatik gönderim; 1.0.1 yapı 22 Apple'dan sürüm nedeniyle döndü) |
| M-N1 | Numune takibi (mobil): liste, filtre (müşteri/ürün), yeni numune (çift + numara / kg), durumlar, siparişe ve müşteriye çevirme, rapor | PR #115 main'de (web #114 üretimde); 8 Aralık Expo derlemesine girecek | M | Birleşti; iOS 1.0.2 derlemesi 12 Aralık başlatıldı (EAS c421445a, TestFlight'a otomatik gönderim; 1.0.1 yapı 22 Apple'dan sürüm nedeniyle döndü) |
| M-N2 | Numunede iade adımı kaldırıldı; renk elle yazılır ve çok parçalı üründe her parça için ayrı seçilir (mobil sipariş sepeti ve yeni numune) | PR #116 main'de (web üretimde); 8 Aralık Expo derlemesine girecek | M | Birleşti; iOS 1.0.2 derlemesi 12 Aralık başlatıldı (EAS c421445a, TestFlight'a otomatik gönderim; 1.0.1 yapı 22 Apple'dan sürüm nedeniyle döndü) |
| M-H2 | Sipariş ekranı: sepet doluyken geri → "Sepet boşaltılsın mı?" → Çık ekranı kapatmıyordu (iOS, pencere kapanırken geri dönüş yok sayılıyordu) | PR #118 main'de; sonraki Expo derlemesine girecek | S | Birleşti; iOS 1.0.2 derlemesi 12 Aralık başlatıldı (EAS c421445a, TestFlight'a otomatik gönderim; 1.0.1 yapı 22 Apple'dan sürüm nedeniyle döndü) |
| M-U1 | Hammadde birimi (kg, gr, ton, lt, metre, cm, m², adet, paket): stok listesi, alış belgesi ve kalem düzenleyicide hammaddenin birimi | PR #120 main'de, web üretimde | S | Birleşti (#120), sonraki Expo derlemesi |
| G-11 | Faturada ödeme durumu yerine cari bakiye | Satış belgesinde bakiye | S | Birleşti ([#121](https://github.com/ozkulfurkan/taban/pull/121)), sonraki Expo derlemesi |
| G-14 | İptal edilen siparişi kalıcı silme | Gelen sipariş detayında "Kalıcı sil" | S | Birleşti ([#121](https://github.com/ozkulfurkan/taban/pull/121)), sonraki Expo derlemesi |
| G-17 | Siparişte gereken hammadde (kg) | Gelen sipariş detayında Gerekli / Stok / Eksik | S | Birleşti ([#121](https://github.com/ozkulfurkan/taban/pull/121)), sonraki Expo derlemesi |
| G-24 (B-4) | Modül seçimi | Kapatılan modüller (oturumdaki `disabledModules`) ana sayfa ve menüde gizlenir | S | Birleşti ([#121](https://github.com/ozkulfurkan/taban/pull/121)), sonraki Expo derlemesi |
| G-24 (B-5) | Tek tıkla Tahsilat Al / Ödeme Yap | Cari detayında doğrudan düğme, kasa otomatik | S | Birleşti ([#121](https://github.com/ozkulfurkan/taban/pull/121)), sonraki Expo derlemesi |
| G-25 | Gelen siparişte kalan çift + kg | Gelen sipariş listesinde kalan çift ve kg (API `remainingQty`, `remainingKg` hazır) | S | Birleşti ([#121](https://github.com/ozkulfurkan/taban/pull/121)), sonraki Expo derlemesi |
| G-26 | Satış detayında asorti ve renk | Mobil satış belgesinde kalem altında numara/çift (API `items[].sizes` hazır) | S | Birleşti ([#121](https://github.com/ozkulfurkan/taban/pull/121)), sonraki Expo derlemesi |
| G-28a | e-Belge durumu | Satış detayında e-Belge kartı (tür, no, durum, tarih, PDF); gönderilmiş satışta Düzenle/Sil gizli | S | Birleşti ([#128](https://github.com/ozkulfurkan/taban/pull/128)), sonraki Expo derlemesi |
| G-28b | e-Belgeli satışı GİB onayıyla silme | "Sil (GİB portalında silindiyse)" → onay → `DELETE ?gibDeleted=1` | S | Birleşti ([#128](https://github.com/ozkulfurkan/taban/pull/128)), sonraki Expo derlemesi |
| G-30 | Gelen e-faturalar (görüntüleme) | Ana sayfada "Gelen Faturalar" kutucuğu ve kaydedilmemiş sayısı; Kaydedilmemiş / Geçmiş sekmeleri, PDF, alışa geçiş, "Yanıt bekliyor"; kaydetme webde (bilgi notu) | S | Birleşti ([#128](https://github.com/ozkulfurkan/taban/pull/128)), sonraki Expo derlemesi |
| G-29 | Çek sahibi, faturalı, makbuz takibi | Listede ve detayda çek sahibi, arama, "Makbuz (N)" sekmesi, Kesildi / geri al | S | Birleşti ([#129](https://github.com/ozkulfurkan/taban/pull/129)), sonraki Expo derlemesi |
| G-18 | Farklı dövizde tahsilat/ödeme: cari tutarı elle | "Cariye kaydedilecek" alanı düzenlenebilir, kurla iki yönlü | S | Birleşti ([#129](https://github.com/ozkulfurkan/taban/pull/129)), sonraki Expo derlemesi |
| G-10 | Tahsilat düzenleme | Cari detayında Ödemeler satırından düzenle / sil; çek ve transferde yalnız tarih ve açıklama. Sevk fişi düzenleme mobilde sevk fişi ekranıyla (G-9) gelecek | S | Birleşti ([#129](https://github.com/ozkulfurkan/taban/pull/129)), sonraki Expo derlemesi |
| G-23 | Her kısmi sevkiyat ayrı satış olarak cariye | Gelen siparişte "Sevkiyatlar ve cari" kartı (işlendi / fiyat bekliyor / işlenmedi, fiyat girişi, Cariye işle); yeni sevkiyatta "Cari hesaba işle" | S | Birleşti ([#130](https://github.com/ozkulfurkan/taban/pull/130)), sonraki Expo derlemesi |
| G-27 (PR-4) | Termin uyarısı | Sipariş listesinde termin gecikti kırmızı, bugün / 2 gün turuncu; "Bugün sevk edilecekler" kutusu. Fiş toplam satırı ve "Siparişte kalan" mobilde sevk fişi ekranıyla (G-9) gelecek | S | Birleşti ([#130](https://github.com/ozkulfurkan/taban/pull/130)), sonraki Expo derlemesi |
| G-13 | Usta modunda müşteri adı | Kullanıcı formunda "Siparişlerde müşteri adını gizle" (mobilde irsaliye düğmesi yok) | S | Birleşti ([#131](https://github.com/ozkulfurkan/taban/pull/131)), sonraki Expo derlemesi |
| G-15 | Firma ağı / firma kodu yalnız sahipte | Firma kodu, Firma Ağı kutucuğu, cari formunda kod alanı ve "Firma koduyla bağla" yalnız yöneticide | S | Birleşti ([#131](https://github.com/ozkulfurkan/taban/pull/131)), sonraki Expo derlemesi |
| G-31 | Gelen e-fatura kalemleri | Alış detayında e-Fatura kalemleri salt okunur, "Stoğa işlendi / Eşleştirilmedi" rozeti (eşleştirme web'de) | S | Birleşti ([#132](https://github.com/ozkulfurkan/taban/pull/132)), sonraki Expo derlemesi |
| G-28c | e-İrsaliye durumu | Gelen sipariş detayında her sevkiyatın e-İrsaliye kartı (no, durum, PDF paylaşımı); gönderim web'de. Gelen faturalar ekranı yalnız e-faturaları gösterir | S | Birleşti ([#138](https://github.com/ozkulfurkan/taban/pull/138)), iOS 1.0.4 ile TestFlight'a gönderildi |
| G-9 | Sevk fişi | Fiş oluşturma, düzenleme/silme, PDF/yazdırma; fişte toplam satırı ve "Siparişte kalan" (yalnız `showLeft` açıksa) | M | Birleşti ([#139](https://github.com/ozkulfurkan/taban/pull/139)), iOS 1.0.4 ile TestFlight'a gönderildi |
| G-21 | Numara bazında kısmi sevkiyat ve kalan sipariş | Sevkiyat penceresinde numara girişi; portalda gönderilen ve kalan | M | Birleşti ([#139](https://github.com/ozkulfurkan/taban/pull/139), [#140](https://github.com/ozkulfurkan/taban/pull/140)), iOS 1.0.4 ile TestFlight'a gönderildi |
| G-27 (PR-1) | Sevkiyatta numara girişi ve özet | Mobil sevkiyatta numara numara giriş (boş = gönderilmez, Kalanın hepsi), kaydetmeden önce özet, cariye işlenmeyecek uyarısı | M | Birleşti ([#139](https://github.com/ozkulfurkan/taban/pull/139)), iOS 1.0.4 ile TestFlight'a gönderildi |
| G-27 (PR-2) | Hızlı sipariş girişi | Mobil yeni siparişte ürün renkleri düğme olarak, son siparişi kopyala, birden çok kalem, numara kartı (+/-) ve aralık doldurma, yarım formu saklama, ürün kartında Renkler düzenleme | M | Birleşti ([#141](https://github.com/ozkulfurkan/taban/pull/141)), iOS 1.0.4 ile TestFlight'a gönderildi |
| G-27 (PR-3) | Sipariş durum çizgisi ve sevkiyat silme | Mobil sipariş ekranında durum çizgisi + sıradaki adım düğmesi, sevkiyat silme (DELETE /api/orders/:id/shipments/:sid), "Eksik kapandı" etiketi, firma içi siparişte onay kartı gizli | M | Birleşti ([#140](https://github.com/ozkulfurkan/taban/pull/140)), iOS 1.0.4 ile TestFlight'a gönderildi |
| PDF alt yazısı | Satış belgesi, ekstre, sevk fişi, sipariş föyü ve katalog PDF'lerinde "Bu belge SoleCost ile hazırlandı · solecost.com" | S | Birleşti ([#143](https://github.com/ozkulfurkan/taban/pull/143)), 1.0.5 derlemesinde (15.12) |
| G-33 | e-Fatura türleri | Satış detayında fatura türü (ticari, istisna, ihraç kayıtlı, tevkifat) ve tevkifat satırı | S | Birleşti ([#147](https://github.com/ozkulfurkan/taban/pull/147)), 1.0.5 derlemesinde (15.12) |
| G-34 | e-İrsaliye PDF | Satış detayında sevk fişinin e-irsaliye kartı; alış detayında gelen e-fatura ve bağlı e-irsaliye PDF'i | S | Birleşti ([#148](https://github.com/ozkulfurkan/taban/pull/148)), 1.0.5 derlemesinde (15.12) |
| G-48 | 0 tutarlı alış | Mobil alış formunda "Alış toplamı 0 olamaz" kontrolü kaldırıldı | S | Birleşti ([#170](https://github.com/ozkulfurkan/taban/pull/170)), 1.0.5 derlemesinde (15.12) |
| G-82 | G-80 ve G-81'in mobil karşılığı | Depolar, üretim, beden stoku, peşin tahsilat, koli birimi, tekrarlayan satış; düzenlemede numara ve koli bilgisinin kaybolması düzeltildi | L | Production'da [#231](https://github.com/ozkulfurkan/taban/pull/231) (sürüm [#234](https://github.com/ozkulfurkan/taban/pull/234); iOS 1.0.10 derlemesinde) |

## Tamamlananlar

| No | Başlık | Alan | PR |
| --- | --- | --- | --- |
| G-2 | Portal müşterisi kendi şifresini değiştirebilsin | Web + mobil | [#39](https://github.com/ozkulfurkan/taban/pull/39) |
| G-3 | Hammadde siparişinde shore seçimi | Web + mobil + API | [#40](https://github.com/ozkulfurkan/taban/pull/40) |
| G-4 | Shore değeri elle girilebilsin | Web + mobil + API | [#40](https://github.com/ozkulfurkan/taban/pull/40) |
| G-5 | Portalda daha önce alınan ürünler üstte | Web + mobil + API | [#39](https://github.com/ozkulfurkan/taban/pull/39) |
| G-6 | Bildirim kutusu | Web + mobil + API | [#41](https://github.com/ozkulfurkan/taban/pull/41) |
| G-7 | Koli etiketi, 1. aşama | Web | [#54](https://github.com/ozkulfurkan/taban/pull/54) |
| G-12 | Usta (üretim) kullanıcısı | Web + mobil | [#76](https://github.com/ozkulfurkan/taban/pull/76), [#78](https://github.com/ozkulfurkan/taban/pull/78) |

---

## G-1 · Mobil uygulamada dil seçimi (Türkçe / İngilizce)
- **Tarih:** 21.11.2026
- **İstek:** "Mobil uygulamada dil seçilmiyor. Ayarlara dil ayarı da koyalım."
- **Mevcut durum:**
  - Mobil uygulamada çeviri altyapısı yok. Ekran metinleri doğrudan Türkçe yazılmış (150'den fazla metin, onlarca ekran).
  - Web'de çeviri altyapısı var: `lib/i18n/translations.ts`, `lib/i18n/portal.ts`, `lib/i18n/language-context.tsx`.
  - Kullanıcı hesabında dil zaten tutuluyor (`User.language`, `PUT /api/settings`); mobil oturum bilgisinde de dönüyor.
- **Önerilen çözüm:**
  1. Mobilde küçük bir çeviri katmanı (`useT()` / `t('…')`). Web'in sözlükleri ortak kullanılır; mobile özgü metinler için `mobile/src/core/i18n.ts` eklenir.
  2. Ayarlar → **Dil**: Türkçe / English.
     - Firma kullanıcısında seçim hesaba kaydedilir, web ile aynı dil olur.
     - Portal kullanıcısında seçim cihazda saklanır.
     - İlk açılışta telefonun dili kullanılır.
  3. Tarih, sayı ve para biçimi seçilen dile göre (`tr-TR` / `en-US`).
  4. Metinler aşamalı çevrilir: önce giriş, ana sayfa, ayarlar ve portal (müşterinin gördüğü yerler), sonra firma ekranları.
- **Etkilenen alanlar:** mobil (ekran metinleri); portal kullanıcısının dili hesapta tutulacaksa API ve veritabanı.
- **Büyüklük:** L (birkaç gün). Yalnızca portal ve temel ekranlarla başlanırsa ilk aşama M.
- **Durum:** Bekliyor

---

## G-2 · Portal müşterisi kendi şifresini değiştirebilsin
- **Tarih:** 21.11.2026
- **İstek:** "Portal hesabında kullanıcı kendi şifresini değiştirebilsin."
- **Mevcut durum:**
  - Mobilde var: portal müşterisi Ayarlar → **Şifre değiştir** (PR #32).
  - Sunucu tarafı da hazır: `POST /api/account/password`, portal kullanıcısını da destekliyor.
  - **Web portalında yok:** şifre değiştirme kartı yalnızca firma Ayarlar sayfasında.
  - **Hata (21.11):** Mobilde portal müşterisi şifre değiştirince "Bu işlem için yetkiniz yok" uyarısı çıkıyor.
    - Neden: portal kullanıcılarının erişebildiği uçlar listesinde (`lib/access.ts` → `PORTAL_API_PREFIXES`) `/api/account/password` yok; ara katman isteği 403 ile reddediyor.
- **Önerilen çözüm:**
  - `PORTAL_API_PREFIXES` listesine `/api/account/password` eklenir.
  - Portal kullanıcısının şifre değiştirmesi API testine eklenir.
  - Web portalına "Hesabım / Şifre değiştir" sayfası ya da kartı eklenir (`app/portal/...`, mevcut `ChangePasswordCard` `portal-credentials` ile).
  - Portal üst menüsüne bağlantı eklenir.
  - Türkçe/İngilizce metinler `lib/i18n/portal.ts`'e eklenir.
- **Etkilenen alanlar:** web portal
- **Büyüklük:** S
- **Durum:** Tamamlandı [#39](https://github.com/ozkulfurkan/taban/pull/39)

---

## G-3 · Hammadde siparişinde renk yerine shore seçimi
- **Tarih:** 21.11.2026
- **İstek:** "Tabancı hammaddeciden sipariş geçtiğinde renk yazmasına gerek olmasın. Onun yerine shore değeri seçsin. Yumuşak, standart ve sert olarak seçim yapsın."
- **Mevcut durum:**
  - Sipariş kaleminde (firma ağı siparişi, portal, mobil) renk alanı her ürün için soruluyor.
  - Üründe `shore` alanı var (`Product.shore`), ama siparişte seçilmiyor.
- **Önerilen çözüm:**
  - Hammadde (çift olmayan birim: kg / metre / adet) siparişinde renk alanı gizlenir; yerine **Shore** seçimi gelir: Yumuşak / Standart / Sert.
  - Taban (çift) siparişinde renk aynen kalır.
  - Seçim sipariş kaleminde (`orderItems[].shore`) saklanır. Şunlarda gösterilir:
    - satıcının sipariş detayı;
    - üretim föyü / PDF;
    - e-postalar;
    - alıcının "verilen siparişler" ekranı.
  - Web (`app/components/order-catalog.tsx`) ve mobil (`mobile/src/components/order-catalog.tsx`) kataloglarında, `lib/orders.ts` → `normalizeOrderItems` doğrulamasında.
- **Karar (21.11):** Hammadde siparişinde renk **tamamen kalkar**. Taban (çift) siparişinde renk aynen kalır.
- **Etkilenen alanlar:** web, mobil, API (veritabanı değişikliği yok; kalemler JSON)
- **Büyüklük:** M
- **Durum:** Tamamlandı [#40](https://github.com/ozkulfurkan/taban/pull/40)

---

## G-4 · Shore değeri elle girilebilsin
- **Tarih:** 21.11.2026
- **İstek:** "Shore değerini manuel giriş yeri olsun; oraya 65 yazsın ama not olarak ±2 shore oynar gibi bir yazı gözüksün."
- **Önerilen çözüm:**
  - G-3'teki seçimin yanında sayı alanı: **Shore (elle)**.
  - Alan 65 değeriyle dolu gelir. Kullanıcı değiştirebilir; elle girilen değer Yumuşak / Standart / Sert seçimiyle birlikte kaydedilir.
  - Alanın altında her zaman küçük not: "Shore değeri ±2 oynayabilir."
  - Not, sipariş detayında ve PDF'te de gösterilir.
  - Doğrulama: 0–100 arası tam sayı.
- **Karar (21.11):** Alan **65 hazır değeriyle** gelir; kullanıcı değiştirebilir.
- **Etkilenen alanlar:** web, mobil, API (G-3 ile birlikte yapılır)
- **Büyüklük:** S
- **Durum:** Tamamlandı [#40](https://github.com/ozkulfurkan/taban/pull/40)

---

## G-5 · Portal müşterisinin daha önce aldığı ürünler üstte listelensin
- **Tarih:** 21.11.2026
- **İstek:** "Her portal müşterisinin hesabında daha önce aldığı ürünler üstte listelensin."
- **Ek istek (21.11):** "Mobilde ürünler portalda gözüksün ya da gözükmesin seçilebilsin; çoklu seçimle de portalda gözükür hale gelsin."
- **Test sonucu (21.11):**
  - Portal kataloğu daha önce alınan ürünleri doğru şekilde üstte ve "Daha önce aldınız" işaretiyle döndürüyor.
  - Bir ürün faturadan, bir ürün siparişten alınmış olarak denendi; alınmamış ürün altta kaldı.
- **Mevcut durum:**
  - Portal **sipariş kataloğunda** (web ve mobil) bu zaten var: daha önce sipariş verilen ya da faturalanan ürünler üstte, "Daha önce aldınız" etiketiyle (commit `a540054`).
  - Ama sıralama müşterinin bu firmadaki sipariş ve fatura geçmişine bakıyor.
- **Önerilen çözüm:**
  - **Mobilde portal görünürlüğü:**
    - Ürün detayında "Portalda göster" anahtarı.
    - Ürün listesinde "Seç" modu: birden çok ürün işaretlenip tek seferde "Portalda göster" ya da "Portalda gizle" yapılır.
    - Kullanılan uçlar: mevcut `PUT /api/products/[id]/portal-visibility`; toplu işlem için yeni `POST /api/products/portal-visibility { ids, visible }` (yalnızca kendi firmasının ürünleri).
  - Gerekirse portal ana sayfasına (web + mobil) "Daha önce aldıklarınız" kısa listesi eklenir; dokununca katalogda o ürün açılır.
- **Karar (21.11):** Portal ana sayfasında ayrıca liste gerekmiyor; sipariş kataloğunda üstte olması yeterli.
- **Etkilenen alanlar:** web portal, mobil portal
- **Büyüklük:** S
- **Durum:** Tamamlandı [#39](https://github.com/ozkulfurkan/taban/pull/39)

## G-6 · Web ve mobilde bildirim kutusu
- **Tarih:** 21.11.2026
- **İstek:** "Mobil ve web'e bildirimler ekleyebilir miyiz? Daha önce gelen bildirimler orada listelense?"
- **Çözüm:**
  - Telefona giden her sipariş bildirimi (yeni sipariş; onay, durum, termin ve sevk) alıcı başına saklanır. Kayıtlar süresiz tutulur, liste sayfalıdır.
  - Web: üst barda zil ve okunmamış sayısı, açılır liste, `/bildirimler` ve `/portal/bildirimler` sayfaları.
  - Mobil: ana sayfa ve portal başlığında zil ve rozet, Bildirimler ekranı.
  - Bildirime dokununca ilgili sipariş açılır ve bildirim okundu olur. "Tümünü okundu yap" seçeneği var.
- **Karar (21.11):** Kapsam şimdilik mevcut sipariş bildirimleri; saklama süresiz.
- **Etkilenen alanlar:** web, mobil, API, veritabanı
- **Büyüklük:** M
- **Durum:** Tamamlandı [#41](https://github.com/ozkulfurkan/taban/pull/41)

## G-7 · Koli etiketi (tabancı ve ayakkabıcı)
- **Tarih:** 24.11.2026
- **İstek:** "Tabancılara ve ayakkabıcılara uygun bir formata getirelim. Onlar genelde koli için barkod yazdırıyor. Kolinin içinde ne var onu yazarlar. Hangi numaradan kaç tane şeklinde. Ve müşteri adı da yazabilirler."
- **Karar (24.11):** Barkod koli kaydına bağlanır. Hammaddeci firmalarda mevcut barkod ekranı aynen kalır. Önce web, mobil sonra.
- **1. aşama (web):**
  - Ürün ve gelen sipariş detayından Koli Etiketi.
  - İki kip: tek numara koli ("37 No × 40 çift") ve asorti koli ("36×1 37×2 …").
  - Etikette müşteri, renk, sipariş no, "Koli 1/3" ve tekrar etmeyen barkod.
  - Durum: tamamlandı [#54](https://github.com/ozkulfurkan/taban/pull/54).
- **2. aşama (mobil, sonraki derlemeye):**
  - Ürün ve sipariş ekranından koli etiketi (PDF / AirPrint).
  - Kamerayla koli barkodunu okutup içeriği görme.
  - İleride sevkiyatta ve stok sayımında okutma.
- **Etkilenen alanlar:** web, mobil, API, veritabanı
- **Büyüklük:** M (web) + M (mobil)
- **Durum:** 1. aşama (web) tamamlandı [#54](https://github.com/ozkulfurkan/taban/pull/54), 2. aşama (mobil) bekliyor

## G-8 · Müşteri portalı geliştirmeleri (mobil karşılıkları)
- **Tarih:** 24.11.2026
- **İstek:** "Geliştirmeye başla. Webte yap ve mobilde yapılacakları not et. Sonra yapacağız onu." Kapsam: "Hepsi" (`docs/PORTAL-DENETIM.md`).
- **Web:** tümü yapıldı, PR [#59](https://github.com/ozkulfurkan/taban/pull/59) birleşti (25.11); migration Neon'da çalıştırıldı.
- **Mobil uyumluluk:** mağazadaki sürüm bozulmaz. API'ler `shipment` (son sevkiyat) alanını dönmeye devam eder; eski biçimli sevkiyat kaydı "son sevkiyat" olarak işlenir.
- **Mobil portal (müşteri):**
  - onaydan önce sipariş iptali (`POST /api/portal/me/orders/:id/cancel`);
  - iptal ve değişiklik talebi; sipariş içi mesajlaşma (`/api/portal/me/orders/:id/messages`), okunmamış rozeti;
  - fiyat ve tahmini tutar: katalogda `price`, sipariş detayında `prices`;
  - sevkiyat listesi (`shipments[]`); her sevkiyatın irsaliyesi: `@shared/delivery-note-html` + `/delivery-note?shipment=` → expo-print ile PDF / paylaş;
  - ana sayfa kartları: termini yaklaşan, sevke hazır, yanıt bekleyen mesajlar;
  - liste filtresi 4 grup (Bekleyen / Üretimde / Sevk edilen / İptal); kaynak etiketi (Portaldan / Firma tarafından);
  - kg ürünlerde miktar girişi; mükerrer gönderimde 409 mesajı.
- **Mobil firma:**
  - gelen siparişte mesajlaşma ve talepleri Onayla/Reddet (`/api/orders/:id/messages`, `…/messages/:mid/resolve`);
  - kısmi sevk girişi: kalan miktarlar ve "Son sevkiyat" anahtarı (`shipment: { mode: 'new' | shipmentId, final }`);
  - yalnızca geçerli durumların listelenmesi (`nextStatuses`, `@shared/order-status`);
  - listede okunmamış mesaj ve talep rozetleri (`unreadMessages`, `openRequest`); irsaliye çıktısı.
- **Mobil firma ağı (alıcı, PR [#61](https://github.com/ozkulfurkan/taban/pull/61)):** verilen sipariş detayında mesajlaşma (`/api/network/orders/:id/messages`), listede `unreadMessages` rozeti; gelen siparişte kutu yalnızca `messaging: true` ise.
- **Etkilenen alanlar:** mobil
- **Büyüklük:** L
- **Durum:** Web tamam, mobil bekliyor

## G-9 · Sevk fişi (mobil karşılığı)
- **Tarih:** 26.11.2026
- **İstek:** "Nakliyeci oradan sevk fişi yazdıracak. Müşteriyi seçip işte şu ürünleri sevk ediyorum dediğinde…"
- **Önerilen çözüm:** Web'deki Sevkiyat ekranının (PR #66) mobil karşılığı. Müşteri seç → açık sipariş kalemleri → miktar → fiş; PDF olarak paylaş/yazdır (AirPrint, Android yazdırma). Yalnız "Sevkiyat" izni olan nakliyeci fiyat görmez, hesaba işleyemez; yetkili kullanıcı "Cari hesaba işle" ile işler. Nokta vuruşlu çıktı web'den kalır.
- **Etkilenen alanlar:** mobil (API hazır: /api/dispatches)
- **Büyüklük:** M
- **Durum:** Web tamam, mobil bekliyor

## G-10 · Tahsilat düzenleme ve sevk fişi sil/düzenle (mobil karşılığı)
- **Tarih:** 26.11.2026
- **İstek:** "Sevk fişi girildiğinde silinemiyor, düzenlenemiyor… girilen tahsilatlar düzenlenemiyor"
- **Önerilen çözüm:** Web'de yapıldı (PR #70): `PUT /api/payments/[id]`, `PUT/DELETE /api/dispatches/[id]`. Mobilde cari ekstresindeki tahsilat satırına "Düzenle" (tutar, tarih, kasa, açıklama; çek/transferde yalnız tarih ve açıklama); mobil sevk fişi (G-9) yapılınca Düzenle/Sil.
- **Etkilenen alanlar:** mobil (API hazır)
- **Büyüklük:** S
- **Durum:** Web tamam, mobil bekliyor

## G-11 · Mobilde fatura ödeme durumu yerine cari bakiye
- **Tarih:** 27.11.2026
- **İstek:** "Faturanın kapanmış olup olmadığı çok önemli değil, önemli olan müşterinin güncel bakiyesi"
- **Önerilen çözüm:** Web'de tahsilat/ödemeler faturaya bağlanmıyor (PR #72). Mobilde `belgeler/satis/[id].tsx` "ödenen" satırı ve `belgeler/index.tsx` durum rozeti (Bekliyor/Kısmi/Ödendi) kaldırılmalı; satış detayında `customerBalance` (API hazır) gösterilmeli.
- **Etkilenen alanlar:** mobil
- **Büyüklük:** S
- **Durum:** Web tamam, mobil bekliyor

## G-12 · Usta (üretim) kullanıcısı — mobil
- **Tarih:** 27.11.2026
- **İstek:** "Sadece siparişleri gören ve sipariş verebilen şekilde üretim departmanına kullanıcı adı şifre verelim. Usta girişi"
- **Önerilen çözüm:** Web'de yapıldı (PR #76). Mobilde yapılan: panelde Siparişler kutucuğu `orders-view`/`material-orders` ile açılır, kullanıcı formunda yeni izinler. Eksik: mobil sipariş ekranında salt okunur kullanıcıya düzenleme düğmeleri gizlenmeli (sunucu zaten 403 veriyor) ve "Yeni hammadde siparişi" (bağlı tedarikçi seç → katalog).
- **Etkilenen alanlar:** mobil
- **Büyüklük:** S
- **Durum:** Tamamlandı ([#76](https://github.com/ozkulfurkan/taban/pull/76), [#78](https://github.com/ozkulfurkan/taban/pull/78)); 28.11 derlemesine girdi

## G-13 · Usta modunda müşteri adını göster / gizle
- **Tarih:** 29.11.2026
- **İstek:** "Siparişler usta modunda açılırken müşteri adı gözüksün veya gözükmesin diye seçilebilsin."
- **Önerilen çözüm:** Kullanıcı formunda Usta profiline "Müşteri adını göster" seçeneği; yeni sayfa izni (`orders-customer`) olarak `allowedPages` içinde tutulur, veritabanı değişikliği gerekmez. İzin yoksa sunucu `/api/orders` (liste ve detay), sipariş PDF/yazdırma ve ürün bazında özette müşteri adı, portal e-postası ve firma ağı alıcı adını boş döner; ekranda "Müşteri" yerine sipariş no ve termin görünür. Web ve mobil aynı kuralla çalışır.
- **Etkilenen alanlar:** web / mobil / API (veritabanı yok)
- **Büyüklük:** S
- **Durum:** Web tamamlandı [#82](https://github.com/ozkulfurkan/taban/pull/82); mobil kısmı bekliyor

## G-14 · İptal edilen siparişi tamamen silme
- **Tarih:** 29.11.2026
- **İstek:** "Siparişi iptal koduna alıyorum ve iptal edilenlerde gözüküyor. Bunda sorun yok fakat tamamen silmek ve görmemek de isteyebilirim."
- **Mevcut durum:** Sipariş silme yumuşak silme; sipariş "İptal" durumuna geçer ve İptal sekmesinde kalır (`DELETE /api/orders/[id]`).
- **Önerilen çözüm:** İptal edilmiş siparişte (yalnız firma sahibi/yönetici) **"Kalıcı sil"** düğmesi; onay penceresiyle kayıt ve bağlı kayıtları (kalemler, durum geçmişi, mesajlar, sevkiyat, koli etiketleri) veritabanından tamamen silinir. Kural: sevk edilmiş, satışa/sevk fişine bağlanmış ya da fason/firma ağı karşı tarafında açık kaydı olan sipariş kalıcı silinemez (önce bağ kaldırılır). İptal sekmesinde toplu "İptal edilenleri temizle" seçeneği de eklenebilir. Web ve mobil.
- **Etkilenen alanlar:** web / mobil / API (veritabanı değişikliği yok)
- **Büyüklük:** S
- **Durum:** Web tamamlandı [#82](https://github.com/ozkulfurkan/taban/pull/82); mobil kısmı bekliyor

## G-15 · Firma ağı ve firma kodu yalnız firma sahibinde
- **Tarih:** 29.11.2026
- **İstek:** "Usta gibi görüntüleyici moddaki kullanıcılar için firma kodu, firma ağı gibi alanlar gözükmesin. Herhangi firma ağına müşteri ya da tedarikçi ekleme yetkisi yok, sadece company owner'lar bunu yapabilir."
- **Mevcut durum:** Firma kodunu yenileme ve bağlantı isteğini onaylama/reddetme zaten yalnız yöneticide. Ancak bağlantı isteği gönderme (`POST /api/network/links`) ve bağlantıyı kaldırma (`DELETE /api/network/links/[id]`) her firma kullanıcısına açık; usta da `material-orders` izni `/api/network/` yolunun tamamını açtığı için yapabiliyor (`lib/access.ts`). Firma kodu (`GET /api/network/code`) herkese görünüyor (mobil Ayarlar, web firma ağı bileşeni).
- **Önerilen çözüm:**
  - Sunucu: bağlantı isteği gönderme, kaldırma, firma kodunu görme ve yenileme yalnız firma sahibi/yöneticide (`hasFullAccess`). Usta için `/api/network/` erişimi yalnız bağlantı listesini okuma, katalog, sipariş verme ve verilen siparişler/mesajlarla sınırlanır.
  - Ekran (web + mobil): yönetici olmayan kullanıcıda Ayarlar'daki firma kodu, Firma Ağı menüsü/kutucuğu, cari formundaki "SoleCost kodu ile bağla" alanı ve cari kartındaki "Bağla" düğmesi gizlenir.
  - Bağlı tedarikçiden sipariş verme (usta için "Yeni hammadde siparişi") açık kalır.
- **Etkilenen alanlar:** web / mobil / API (veritabanı yok)
- **Büyüklük:** S
- **Durum:** Web tamamlandı [#82](https://github.com/ozkulfurkan/taban/pull/82); mobil kısmı bekliyor

## G-16 · Raporlar: Satış ve Alış raporu
- **Tarih:** 29.11.2026
- **İstek:** "Projeme bir Satış ve Ciro Raporu modülü eklemek istiyorum: seçilen tarih aralığında toplam ciroyu her döviz türünde ayrı ayrı, toplam kaç çift ayakkabı ve kaç kg hammadde sattığımı ve bunları ürün bazında görmek." Sonra: "Raporlar menüsünde Satış ve Alış raporu. İçerisinde ürüne göre listeleme, müşteri kategorisine göre listeleme şeklinde filtreler olsun. Sonrasında başka raporlar da eklenebilir şekilde kurgulayalım." Dashboard'da "Kasım ayında şu kadar kg hammadde, şu kadar çift taban sattınız" bilgisi; mobilde Raporlar menüsünde, web'de menüye Raporlar sayfası.
- **Kararlar:** ülke/şehir, temsilci ve ihracat filtreleri bu sürümde yok; ödeme durumu en eskiden kapatma ile; satışta yalnız faturalar; ürünler birime göre (çift / kg ayrı, ton → kg).
- **Önerilen çözüm (özet):**
  - Genişletilebilir rapor altyapısı; ilk rapor Satış / Alış / Karşılaştırma.
  - Listeleme: ürüne, müşteri (tedarikçi) kategorisine ya da cariye göre.
  - Döviz başına net/brüt ciro ve hedef dövizde genel toplam; birim başına miktar; önceki dönemle karşılaştırma.
  - Grafikler, sıralanabilir tablo ve belge detayı, Excel/PDF dışa aktarma, favori filtreler.
  - Yeni tablolar: TCMB günlük kur (`ExchangeRate`) ve kayıtlı filtreler (`SavedReport`). Fatura ve alış kalemine birim kopyası.
  - Dashboard'a "Bu ay satılan / alınan" kartı.
  - Ayrıntılı plan: [plans/raporlar-satis-alis.md](plans/raporlar-satis-alis.md)
- **Etkilenen alanlar:** web / mobil / API / veritabanı
- **Büyüklük:** L (web) + M (mobil)
- **Durum:** Web tamamlandı [#83](https://github.com/ozkulfurkan/taban/pull/83); mobil bekliyor

## G-17 · Siparişte gereken hammadde (kg)
- **Tarih:** 30.11.2026
- **İstek:** "Burada tabancı sipariş oluşturduğunda gereken hammadde kg yazmalı." (gelen sipariş detayı, Hammadde Seçimleri bölümü)
- **Mevcut durum:**
  - Sipariş detayında Hammadde Seçimleri satırındaki kg değeri hammaddenin **stoğu**; etiketsiz olduğu için gereken miktar gibi okunuyor.
  - Gereken kg zaten hesaplanıyor (`calcMaterialReqs`, `app/orders/[id]/page.tsx`: parça gramı × (1 + fire %) × çift; paket siparişte kalem kalem). Ancak "Hammadde Gereksinimi" tablosu yalnız sipariş **Üretimde** iken görünüyor.
- **Önerilen çözüm:**
  - Web sipariş detayı:
    - Hammadde Seçimleri satırında "Gerekli: X kg · Stok: Y kg"; stok yetmiyorsa kırmızı "Eksik: Z kg".
    - Hammadde Gereksinimi tablosu sipariş alındığından itibaren görünür; sevk edilmiş ve iptal edilmiş siparişte gizli.
  - Yeni sipariş formu (elle sipariş): bedenler girilirken seçilen hammaddeler için tahmini gereken kg anında görünür.
  - Sipariş föyü (PDF / yazdır): hammadde ve gereken kg satırı.
  - İsteğe bağlı: Gelen siparişler "Ürün bazında" görünümünde bekleyen siparişlerin toplam hammadde ihtiyacı (hammadde başına kg).
  - Mobil: gelen sipariş detayında aynı Gerekli / Stok / Eksik bilgisi.
  - Usta (salt okunur) da görür; fiyat içermez.
- **Etkilenen alanlar:** web / mobil (API değişikliği yok; reçete sipariş detayında zaten geliyor)
- **Büyüklük:** S (web) + S (mobil)
- **Durum:** Bekliyor

## G-18 · Mobil: farklı dövizde tahsilat/ödemede cariye kaydedilecek tutar elle girilebilsin
- **Tarih:** 01.12.2026
- **İstek:** "Bu ekran ödeme yap ekranı. Aynı şekilde tahsilat alırken de farklı döviz tipinde ödeme hesaba girilecek tutar elle girilebilsin."
- **Mevcut durum:**
  - Mobil tahsilat/ödeme ekranında (`mobile/src/app/(app)/cariler/[kind]/[id]/hareket.tsx`) kasa/banka dövizi carininkinden farklıysa yalnız "Tutar (hesap dövizi)" ve "Kur" girilebiliyor; "Cariye kaydedilecek" tutar yalnız hesaplanıp gösteriliyor.
  - Web'de ("Kaydedilecek tutar") bu alan düzenlenebilir ve kurla iki yönlü bağlı.
- **Önerilen çözüm** (web ile aynı; tahsilat ve ödeme aynı ekran):
  - Üç alan: hesaptan çıkan / hesaba giren tutar (hesap dövizi), kur, **cariye kaydedilecek tutar** (cari dövizi, düzenlenebilir).
  - İki yönlü bağ: tutar ya da kur değişince cari tutarı, cari tutarı değişince kur yeniden hesaplanır (kur = hesap tutarı / cari tutarı, 4 hane). TCMB önerisi ilk değer.
  - Kayıt mevcut alanlarla: `amount` = cari tutarı, `originalAmount` = hesap tutarı, `exchangeRate`, açıklamada kur notu. API ve veritabanı değişmez.
  - Üç değer de 0'dan büyük olmalı. Kur TCMB önerisinden %10'dan fazla saparsa "Kuru kontrol edin" uyarısı çıkar; kayıt engellenmez.
  - Tahsilat ve ödeme düzenleme ekranına (G-10) da aynı alan eklenir.
- **Etkilenen alanlar:** mobil
- **Büyüklük:** S
- **Durum:** Bekliyor

## G-19 · Hammaddeci maliyet hesaplayıcıda sabit hammadde satırları kaldırılsın
- **Tarih:** 01.12.2026
- **İstek:** "Hammaddeci modunda maliyet hesaplama modülünde SBS, Kristal, Yağ, Kalsit vs. yazılı geliyor. Onlar gelmesin, çünkü her hammaddeci TPR hammadde üretmiyor. Ürünleri kendi eklesin."
- **Mevcut durum:** `app/hesaplayici/new/page.tsx` içindeki sabit `DEFAULT_ITEMS` (SBS, Kristal, Yağ, Kalsit, Titandiyoksit, Optik Beyaz Boya); yeni hesaplama bu 6 satırla başlıyor.
- **Önerilen çözüm:**
  - `DEFAULT_ITEMS` kaldırılır; yeni hesaplama tek boş satırla başlar.
  - Malzeme adı alanında öneri listesi: firmanın daha önce kaydettiği hesaplamalardaki malzeme adları (`GET /api/hesaplayici`); sabit ad yok.
  - Boş adlı satırlar kayıtta atlanır. Kayıtlı hesaplamalar etkilenmez.
- **Etkilenen alanlar:** web (mobilde bu ekran yok; veritabanı yok)
- **Büyüklük:** S
- **Durum:** Bekliyor (gece çalıştırılacak)

## G-20 · Belgelerin saati 00:00 kaydediliyor
- **Tarih:** 01.12.2026
- **İstek:** "Bütün satışların saati 00:00 olarak kaydediliyor. Burada da düzeltme şart."
- **Karar:** gece listesi; eski kayıtlara kayıt anının saati verilecek.
- **Mevcut durum:**
  - Formlar tarihi yalnız gün olarak gönderiyor (`type="date"`, mobil de "YYYY-MM-DD").
  - Sunucu `parseDateInput` (`lib/time.ts`) ile bunu İstanbul gece yarısına çeviriyor: satış `lib/sale-invoice.ts`, alış `app/api/purchases/route.ts`, tahsilat/ödeme `app/api/payments/route.ts`, çek `app/api/cek/route.ts` ve `cek/bulk`, sevk fişi `lib/dispatch.ts`.
  - Listeler saati gösterdiği için hepsi 00:00 görünüyor. Fatura düzenleme orijinal saati zaten koruyor.
- **Önerilen çözüm:**
  - `lib/time.ts` → `parseDocDate(value)`: yalnız gün gelirse, bugünse şu an; başka günse o gün + şu anki İstanbul saati; saatli değer aynen.
  - Satış/iade, alış/alış iadesi, tahsilat/ödeme, çek, sevk fişi oluşturmada bu kullanılır. Düzenlemede gün değişirse saat korunur (ödeme ve alış düzenleme de fatura gibi).
  - Mobil aynı sunucu kuralından yararlanır; mobil derleme gerekmez.
  - Eski kayıtlar: tek seferlik SQL (Neon'da çalıştırılır). Saati tam İstanbul 00:00 olan kayıtlara günü değiştirmeden `createdAt` saati (İstanbul) verilir. Tekrar çalıştırılması güvenli.
  - Testler: `parseDocDate` birim testi; yeni satış, alış ve ödemenin saati 00:00 değil ve günü doğru; rapor ve ekstre gün filtreleri etkilenmez.
- **Etkilenen alanlar:** web / API / veri düzeltmesi (mobil otomatik)
- **Büyüklük:** S
- **Durum:** Bekliyor (gece çalıştırılacak)

## G-21 · Numara bazında kısmi sevkiyat ve kalan sipariş
- **Tarih:** 01.12.2026
- **İstek:** "Tabancı veya ayakkabıcı 36 numaradan 40 numaraya 50'şer çift sipariş eklenmiş. Fakat 25'er çift sevk edecek ya da bazı numaraları önden sevk edecek. Kalan siparişler gözükecek."
- **Kararlar (01.12):** sevkiyatta numara numara miktar girilir; yalnız gerçekleşen sevkler ve kalan (ileriye dönük plan yok); kalan sipariş detayında ve müşteri portalında görünür; hepsi gidince otomatik kapanır, ayrıca "Kalanı kapat" ile elle kapatılabilir.
- **Mevcut durum:** Kısmi sevkiyat var ama kalem (ürün) toplamı üzerinden: `OrderShipment.items: [{ index, shipped }]`, kalan hesabı `lib/shipment.ts` (`shippedSoFar`, `remainingLines`). Sevkiyatta numara bilgisi yok.
- **Önerilen çözüm:**
  - Veri (veritabanı değişmez): sevkiyat kalemine `sizes: { "36": 25, … }`; `shipped` = toplam. Eski numarasız sevkiyatlar toplam olarak geçerli. kg/metre kalemlerde bugünkü toplam giriş kalır.
  - Hesap (`lib/shipment.ts`, ortak): kalem ve numara başına sipariş / sevk / kalan; kalanı aşan numara uyarısı, kesirli/negatif çift reddi.
  - Web sevkiyat formu: çift kalemlerde numara numara giriş (varsayılan kalanın tamamı); paket siparişte kalem kalem.
  - Sipariş detayı: beden tablosunda Sipariş / Sevk edilen / Kalan; sevkiyat listesinde her sevkin numaraları; "Kısmi sevk edildi" görünümü.
  - "Kalanı kapat": kalan iptal sayılır, sipariş "Sevk Edildi (eksik kapandı)", durum geçmişine not, müşteriye bildirim. Yalnız sipariş düzenleme yetkisinde.
  - Müşteri portalı (web + mobil): numara bazında gönderilen ve kalan.
  - Sevk fişi ve irsaliye: siparişten fişte numara bazında kalan gelir; fiş/irsaliye PDF'inde numaralar.
  - İleride: sevkiyattaki numaralar koli etiketine öneri olarak gelebilir.
  - Mobil: gelen sipariş sevkiyat penceresinde numara girişi, portal tarafında kalan (derleme gerekir).
  - Testler: numara bazında kalan, eski sevkiyat uyumu, iki kısmi sevkle otomatik kapanma, "Kalanı kapat", portal yanıtı, firma ayrımı.
- **Etkilenen alanlar:** web / mobil / API (veritabanı değişmez)
- **Büyüklük:** M (web) + M (mobil)
- **Durum:** Bekliyor

## G-22 · Hammaddeci hesaplayıcıda ondalıklı sayı girilemiyor (hata)
- **Tarih:** 01.12.2026
- **İstek:** "Hammaddeci modunda hesaplama sayfasında ondalıklı sayılarla giriş yapamıyorum, fiyatlar kısmında."
- **Neden:** `app/hesaplayici/new/page.tsx` ve `app/hesaplayici/[id]/page.tsx` içinde `updateItem` yazılan değeri hemen sayıya çeviriyor (`Number(value)`) ve kutu bu sayıyı gösteriyor (`value={item.unitPriceExVat || ''}`). "12," yazınca değer "12." → 12 olur ve virgül anında silinir; "0,05" gibi değerler de yazılamaz. Aynı durum miktar ve KDV dahil fiyat kutusunda da var.
- **Önerilen çözüm:** Kutularda yazılan metin ayrı tutulur (ör. `qtyText`, `priceExText`, `priceInText`), hesap metinden çözülen sayıyla yapılır; KDV hariç ↔ dahil karşılığı karşı kutuya yazılır ama kullanıcının yazdığı kutu bozulmaz. Kayıtta sayıya çevrilir. Yeni ve kayıtlı hesaplama sayfalarının ikisinde; G-19 ile aynı sayfada birlikte yapılır. Testlerle "12,5", "0,0625", "1.234,56" girişleri doğrulanır.
- **Etkilenen alanlar:** web
- **Büyüklük:** S
- **Durum:** Bekliyor (gece, G-19 ile birlikte)

<!--
Kayıt şablonu:

## G-n · Başlık
- **Tarih:**
- **İstek:** (kullanıcının sözleriyle)
- **Önerilen çözüm:**
- **Etkilenen alanlar:** web / mobil / API / veritabanı
- **Büyüklük:** S / M / L
- **Durum:** Bekliyor
-->

## G-23 · Her kısmi sevkiyat ayrı satış olarak cariye işlensin
**Tarih:** 01.12.2026

**İstek:** "Bu şekilde sevk ettiğimde her kısmi sevki cariye nasıl işleyeceğim. Ayrı ayrı işlenmesi lazım." Plan geri bildirimi: "Sevk edilen fişler sevkiyat ekranına düşsün. Sipariş detay sayfasında da cariye işlensin ama işlenmediyse fiyat girilmediyse vs orda da gözüksün."

**Çözüm (web, [#90](https://github.com/ozkulfurkan/taban/pull/90)):**
- Sipariş ekranından girilen her sevkiyat bir sevk fişi açar (Sevkiyat ekranında görünür); "Cari hesaba işle" ile ayrı satış olur.
- Sipariş detayında her sevkiyatın cari durumu görünür: işlendi (satış no), fiyat bekliyor (fiyat orada girilir), işlenmedi ("Cariye işle").
- Fişi olan sevkiyat sevk fişinden düzenlenir.
- Sevk fişinde numara numara giriş; numaralar fiş çıktısında.

**Mobil:** gelen sipariş sevkiyatında aynı seçenek ve durum gösterimi (bekliyor).

## G-24 · Uçtan uca test raporu düzeltmeleri
**Tarih:** 01.12.2026 · **Rapor:** [TEST-RAPORU-2026-12.md](TEST-RAPORU-2026-12.md)

Kullanıcının madde madde seçimleri:
- **H-1** Taban Hesaplama: hammadde fiyatı kurla çevrilsin.
- **H-2** E-posta: yalnız yeni kayıtlar küçük harf; giriş harf büyüklüğünden bağımsız (mevcut kayıtlara SQL yok).
- **H-3** Fatura KDV: firma varsayılanı.
- **H-4** TL varsayılan + kur 1 iken uyarı.
- **H-5** Şifremi unuttum: nötr mesaj.
- **H-6** Varsayılan Türkçe + giriş/kayıtta TR/EN anahtarı.
- **H-7** Alışta KDV seçilebilsin (varsayılan firma oranı).
- **H-8/H-9** Hesaplamada etiket, formül, kâr marjı 0–99.
- **H-10..H-12** Esnek girdi kuralları.
- **H-13, H-14, H-16, H-18** Küçük düzeltmeler (H-15, H-17 yapılmayacak).
- **Öneriler:** B-5 tek tıkla Tahsilat Al; B-1 ilk giriş; B-7/B-8 fatura kalemi satırda + KDV üstte; B-11/B-12 rapor ve müşteri formu sadeleştirme; B-3 tek maliyet hesaplama (eski kayıtlar okunur + ürüne dönüştür); B-4 modül seçimi (herkeste hepsi açık); B-10 mobilde kart görünümü.

