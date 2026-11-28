// Ham ekranlara başlık ve telefon çerçevesi ekler (1320 × 2868). Kullanım: tools/store-shots/README.md
import { chromium } from 'playwright';
import { readFileSync } from 'fs';
const [RAW, OUT] = process.argv.slice(2);
const items = [
  ['home', '1-ana-sayfa', 'Tüm işletmeniz<br>tek ekranda', 'Cari, sipariş, çek, kasa ve stok'],
  ['party', '2-cari-kart', 'Cari bakiye<br>her an elinizde', 'Tahsilat, satış, çek ve ekstre tek dokunuşla'],
  ['orders', '3-siparisler', 'Siparişleri<br>anında görün', 'Portal ve firma ağından gelen siparişler'],
  ['cekler', '4-cek-portfoyu', 'Çek portföyü<br>vadesiyle birlikte', 'Bankaya verin, tahsil edin, ciro edin'],
  ['accounts', '5-kasa-banka', 'Kasa ve banka<br>dövizli bakiyeler', 'TRY, USD ve EUR hesaplar bir arada'],
  ['reports', '6-raporlar', 'Alacak, borç<br>ve satış özeti', 'Vadesi yaklaşan çekler dahil'],
  ['bell', '7-bildirimler', 'Yeni sipariş gelince<br>haberiniz olsun', 'Anlık bildirim ve sipariş mesajları'],
];
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' });
const p = await b.newPage({ viewport: { width: 440, height: 956 }, deviceScaleFactor: 3 });
for (const [src, name, title, sub] of items) {
  const img = 'data:image/png;base64,' + readFileSync(`${RAW}/${src}.png`).toString('base64');
  await p.setContent(`<html><body style="margin:0;width:440px;height:956px;overflow:hidden;font-family:'Inter',sans-serif;
    background:linear-gradient(170deg,#8E2440 0%,#7B1E34 45%,#5A1426 100%);display:flex;flex-direction:column;align-items:center">
    <div style="color:#fff;text-align:center;padding:52px 24px 0;">
      <div style="font-size:34px;line-height:1.15;font-weight:800;letter-spacing:-0.5px">${title}</div>
      <div style="font-size:16px;margin-top:12px;opacity:.85;font-weight:500">${sub}</div>
    </div>
    <div style="margin-top:34px;width:336px;height:730px;border-radius:44px;background:#111;padding:9px;box-shadow:0 24px 60px rgba(0,0,0,.45)">
      <img src="${img}" style="width:336px;height:730px;object-fit:cover;object-position:top;border-radius:36px;display:block"/>
    </div></body></html>`);
  await p.waitForTimeout(300);
  await p.screenshot({ path: `${OUT}/${name}.png` });
  console.log(name);
}
await b.close();
