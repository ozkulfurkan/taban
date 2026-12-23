// Genel tanıtım: ana sayfa, menü, bildirimler, destek
export default {
  slug: 'genel',
  kicker: 'Başlangıç',
  title: 'SoleCost’a Genel Bakış',
  summary: ['Ana sayfa ve özet kartlar', 'Sol menü: modüller nerede', 'Bildirim zili', 'Ayarlar ve destek'],
  async run(h) {
    const { p } = h;
    await h.go('/dashboard', 2000);
    await h.say('Giriş yaptığınızda Ana Sayfa açılır: toplam alacak, borç ve günlük/aylık ciro bir bakışta görünür.', 3600);
    await h.point(p.getByText('Bekleyen Siparişler').first(), 1600);
    await h.say('Bekleyen siparişler, kasa ve banka varlıkları ve vadesi yaklaşan çekler burada listelenir.', 3200);
    await h.scroll(400, 1200); await h.scroll(-400, 800);
    const side = p.getByTestId('sidebar');
    await h.click(side.getByTestId('nav-group-sales'), 1200);
    await h.say('Sol menü gruplara ayrılır; gruba basınca sayfaları açılır. Satış: müşteriler, satışlar, gelen siparişler ve sevkiyat.', 3400);
    await h.click(side.getByTestId('nav-group-purchasing'), 1000);
    await h.say('Alış: tedarikçiler, alışlar, gelen e-belgeler ve verdiğiniz siparişler.', 2800);
    await h.click(side.getByTestId('nav-group-production'), 1000);
    await h.say('Ürün ve Üretim: ürünler, hammaddeler, maliyet hesaplama ve fason.', 2800);
    await h.click(side.getByTestId('nav-group-finance'), 1000);
    await h.say('Finans: kasa ve banka hesapları, çek portföyü ve makbuzlar.', 2800);
    await h.point(p.getByTestId('notification-bell'), 800);
    await h.say('Zil simgesi bildirimlerinizi gösterir: yeni sipariş, mesaj, sevkiyat…', 1200);
    await h.click(p.getByTestId('notification-bell'), 2200);
    await h.say('Bir bildirime tıklayınca ilgili kayıt açılır.', 2000);
    await p.keyboard.press('Escape'); await h.click(p.locator('h1').first(), 600);
    await h.point(p.getByRole('link', { name: /Destek Merkezi/ }).first(), 800);
    await h.say('Takıldığınız yerde "Destek Merkezi"nden bize talep açabilirsiniz.', 2600);
    await h.click(side.getByTestId('nav-group-settings'), 800);
    await h.click(side.getByRole('link', { name: 'Genel Ayarlar', exact: true }), 1800);
    await h.say('Ayarlar: firma bilgileri, logo, döviz kurları, KDV oranı, dil ve şifre burada.', 3400);
    await h.scroll(500, 1500);
  },
  recap: ['Ana Sayfa: özet ve bekleyen işler', 'Sol menü: Satış, Alış, Ürün ve Üretim, Finans', 'Zil: bildirimler · Ayarlar: firma bilgileri'],
};
