// Seri 2 takvimi (5–11 Aralık 2026, Europe/Istanbul): günde 2 post + 2 story.
// A: post 09:38, story 12:37 · B: post 18:38, story 21:37
// Görseli olan slotlar render.mjs ile public/ig/seri2/<slot>-{post,story}.jpg olarak üretilir;
// `old` olanlar mevcut 14 günlük serinin paylaşılmamış günleridir (public/ig/gun-NN-*.jpg, metinleri aynen).

const CTA = '👉 solecost.com — kaydol, 1 yıl ücretsiz kullan.';
const TAGS = '#solecost #ayakkabısektörü #ayakkabıimalatı #tabanüretimi #hammadde #deri #sayacı #ayakkabımalzemeleri #önmuhasebe #stoktakibi #istanbul';
const cap = (body, extra = '') => `${body}\n\n${CTA}\n\n${TAGS}${extra ? ` ${extra}` : ''}`;

export const SLOTS = [
  {
    slot: '2026-12-05-a', theme: 'dark', kicker: 'Numune takibi',
    post: { title: 'Kime hangi numune gitti?', sub: 'Bekleyen, müşteride, siparişe dönen. Hepsi tek listede.', visual: { phone: 'p-numune-liste.png', w: 400, list: ['Bekleyen', 'Müşteride', 'Siparişe dönen'] } },
    story: { title: 'Numune defteri artık ekranda.', sub: 'Kimden cevap beklediğinizi bir bakışta görün.', visual: { phone: 'p-numune-detay.png', w: 560 } },
    caption: cap("Hangi müşteriye hangi numune gitti, kimden cevap bekleniyor? 👟\n\nSoleCost'ta numunelerinizi kaydedin. Bekleyen, müşteride olan ve siparişe dönen numuneleri tek listede görün. İsterseniz numune gönderildiğinde stoktan düşer, müşterinin geri bildirimi kayıtta kalır.", '#numune'),
  },
  { slot: '2026-12-05-b', old: 11 },
  {
    slot: '2026-12-06-a', theme: 'light', kicker: 'Sevk fişi',
    post: { title: 'Mal yola çıktı, fiş hazır.', sub: 'Renk ve numara dağılımı fişte. İsterseniz cariye işleyin.', visual: { src: 'w-sevk-fisi.png', x: 30, y: 190, w: 1520, h: 500, paper: true } },
    story: { title: 'Siparişten sevk fişine tek adım.', sub: 'Fişi yazdırın, isterseniz cariye işleyin.' },
    caption: cap("Mal yola çıktı, fiş nerede? 🚚\n\nSoleCost'ta siparişten sevk fişi hazırlayın. Ürün, renk ve numara dağılımı fişe yazılı gelir. Fişi yazdırın; isterseniz cariye işleyin, tutar müşterinin hesabına geçsin."),
  },
  {
    slot: '2026-12-06-b', theme: 'dark', kicker: 'Numune raporu',
    post: { title: 'Hangi numune siparişe döndü?', sub: 'Müşteriye, ürüne ya da aya göre dönüş oranı.', visual: { phone: 'p-numune-rapor.png', w: 400, list: ['Müşteriye göre', 'Ürüne göre', 'Aya göre'] } },
    story: { title: 'Numune gönderdiniz. Sonuç?', sub: 'Dönüş oranı, bekleyenler ve numune maliyeti tek raporda.', visual: { phone: 'p-numune-rapor.png', w: 560 } },
    caption: cap("Gönderdiğiniz numunelerin kaçı siparişe döndü? 📊\n\nSoleCost numune raporu müşteriye, ürüne ya da aya göre siparişe dönüş oranını, bekleyen numuneleri ve numune maliyetini gösterir. Raporu Excel'e aktarabilirsiniz.", '#numune'),
  },
  {
    slot: '2026-12-07-a', theme: 'light', kicker: 'Kısmi sevk',
    post: { title: 'Hazır olanı gönderin, kalanı unutmayın.', hs: 76, sub: 'Numara numara sevk edilen ve kalan çift siparişte.', visual: { src: 'w-siparis-kismi.png', x: 1045, y: 705, w: 955, h: 500 } },
    story: { title: 'Siparişin bir kısmı yola çıktı.', sub: 'Hangi numaradan kaç çift kaldığını görün.' },
    caption: cap("Siparişin hepsi hazır değil ama bir kısmı yola çıkmalı… 📦\n\nSoleCost'ta numara numara kısmi sevk yapın. Hangi numaradan kaç çift gittiği ve kaç çift kaldığı siparişte görünür."),
  },
  { slot: '2026-12-07-b', old: 12 },
  {
    slot: '2026-12-08-a', theme: 'dark', kicker: 'Numune',
    post: { title: 'Çiftle de, kiloyla da numune.', sub: 'Hammaddecide numune kg ile kaydedilir.', visual: { phone: 'p-numune-kg.png', w: 400, list: ['Çift ya da kg', 'Stoktan düşer', 'Ücretliyse cariye'] } },
    story: { title: 'Ücretli numune cariye işlensin.', sub: 'Satış faturası kesilir, tutar müşterinin hesabına geçer.', visual: { phone: 'p-numune-ucretli.png', w: 560 } },
    caption: cap("Taban numunesi çiftle, granül numunesi kiloyla gider. ⚖️\n\nSoleCost'ta hammaddeciler numuneyi kg ile kaydeder. Ücretli numunede satış faturası kesilir, tutar müşterinin carisine işlenir.", '#numune'),
  },
  {
    slot: '2026-12-08-b', theme: 'light', kicker: 'Koli etiketi',
    post: { title: 'Koli etiketi siparişten çıksın.', sub: 'Ürün, renk, müşteri ve numara başına çift adedi.', visual: { src: 'w-koli-modal.png', x: 0, y: 0, w: 1344, h: 1530 } },
    story: { title: 'Etiketleri elle yazmayın.', sub: 'Tek numara ya da asorti koli, siparişten hazır.' },
    caption: cap("Koliler hazır, etiketler hâlâ elle mi yazılıyor? 🏷️\n\nSoleCost'ta koli etiketini siparişten basın. Ürün, renk, müşteri adı ve numara başına çift adedi etikette yazılı gelir. Tek numara ya da asorti koli seçin."),
  },
  {
    slot: '2026-12-09-a', theme: 'dark', kicker: 'Parça parça renk',
    post: { title: 'Taban iki renkli mi? Her parçaya ayrı renk.', hs: 76, sub: 'Sipariş, sevk fişi ve faturada aynı renk.', visual: { src: 'w-siparis-renk.png', x: 250, y: 975, w: 1250, h: 370 } },
    story: { title: '1.RENK Siyah, 2.RENK Beyaz.', sub: 'Parça sayısı kadar renk seçimi.' },
    caption: cap("Taban iki renkli, sipariş tek satır… 🎨\n\nÜrün birden çok parçadan oluşuyorsa SoleCost'ta her parçanın rengini ayrı seçin. Aynı renk bilgisi siparişten sevk fişine ve faturaya aynen geçer. Listede olmayan rengi elle yazabilirsiniz."),
  },
  { slot: '2026-12-09-b', old: 13 },
  {
    slot: '2026-12-10-a', theme: 'light', kicker: 'Numune',
    post: { title: 'Önce numune, sonra müşteri.', sub: 'Cari kartı olmayan firmaya da numune gönderin.', visual: { phone: 'p-numune-aday.png', w: 400, list: ['Aday firmaya numune', 'Geri bildirim', 'Müşteriye çevir'] } },
    story: { title: 'Aday firma beğendi mi?', sub: 'Müşteriye çevirin, siparişi numuneden açın.', visual: { phone: 'p-numune-aday.png', w: 560 } },
    caption: cap("Yeni bir firma numune istedi ama henüz cari kartı yok mu? 🤝\n\nSoleCost'ta numuneyi aday firmaya gönderin. Beğenirse \"Müşteriye çevir\" ile cari kartını açın, ardından siparişi numuneden oluşturun.", '#numune'),
  },
  {
    slot: '2026-12-10-b', theme: 'dark', kicker: 'Hammadde ihtiyacı',
    post: { title: '600 çift sipariş. Kaç kilo hammadde?', hs: 80, sub: 'Her parçanın gereken kg’ı ve stok yan yana.', visual: { src: 'w-siparis-kismi.png', x: 67, y: 705, w: 950, h: 690 } },
    story: { title: 'Sipariş girildi, hesap hazır.', sub: 'Gereken hammadde kg ile, stokla birlikte.' },
    caption: cap("600 çift sipariş geldi. Kaç kilo hammadde lazım? 🧮\n\nSoleCost, siparişteki numara dağılımına ve ürün kartındaki parça listesine göre her hammaddenin gereken kg'ını hesaplar, depodaki stokla yan yana gösterir."),
  },
  {
    slot: '2026-12-11-a', theme: 'dark', kicker: 'Mobil uygulama',
    post: { title: "SoleCost iPhone'da.", sub: 'Web hesabınızla giriş yapın.', visual: { phone: 'm-ana.png', w: 400, list: ['Cari ve tahsilat', 'Siparişler', 'Bildirimler'] } },
    story: { title: 'İşiniz cebinizde.', sub: "App Store'da SoleCost'u arayın.", visual: { phone: 'm-cariler.png', w: 560 } },
    caption: cap("SoleCost iPhone'da. 📱\n\nCari bakiyeler, tahsilat, siparişler ve bildirimler cebinizde. App Store'da SoleCost'u arayın, web'de kullandığınız e-posta ve şifreyle giriş yapın."),
  },
  { slot: '2026-12-11-b', old: 14 },
];
