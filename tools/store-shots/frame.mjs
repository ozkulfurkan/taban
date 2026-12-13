// Ham ekranlara başlık ve telefon çerçevesi ekler. Boyut: 6.9 (varsayılan, 1320 × 2868) ya da 6.5 (1284 × 2778).
// Kullanım: node frame.mjs <ham-klasör> <çıktı-klasör> [6.9|6.5] — ayrıntı tools/store-shots/README.md
import { chromium } from 'playwright';
import { readFileSync } from 'fs';
const [RAW, OUT, SIZE = '6.9'] = process.argv.slice(2);
// App Store kabul edilen boyutlar (@3x): 6.9" 440×956 → 1320×2868, 6.5" 428×926 → 1284×2778
const VW = SIZE === '6.5' ? 428 : 440, VH = SIZE === '6.5' ? 926 : 956;
const k = VH / 956;
const PW = Math.round(336 * k), PH = Math.round(730 * k);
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
const p = await b.newPage({ viewport: { width: VW, height: VH }, deviceScaleFactor: 3 });
for (const [src, name, title, sub] of items) {
  const img = 'data:image/png;base64,' + readFileSync(`${RAW}/${src}.png`).toString('base64');
  await p.setContent(`<html><body style="margin:0;width:${VW}px;height:${VH}px;overflow:hidden;font-family:'Inter',sans-serif;
    background:linear-gradient(170deg,#8E2440 0%,#7B1E34 45%,#5A1426 100%);display:flex;flex-direction:column;align-items:center">
    <div style="color:#fff;text-align:center;padding:${Math.round(52 * k)}px 24px 0;">
      <div style="font-size:34px;line-height:1.15;font-weight:800;letter-spacing:-0.5px">${title}</div>
      <div style="font-size:16px;margin-top:12px;opacity:.85;font-weight:500">${sub}</div>
    </div>
    <div style="margin-top:${Math.round(34 * k)}px;width:${PW}px;height:${PH}px;border-radius:44px;background:#111;padding:9px;box-shadow:0 24px 60px rgba(0,0,0,.45)">
      <img src="${img}" style="width:${PW}px;height:${PH}px;object-fit:cover;object-position:top;border-radius:36px;display:block"/>
    </div></body></html>`);
  await p.waitForTimeout(300);
  await p.screenshot({ path: `${OUT}/${name}.png` });
  console.log(name);
}
await b.close();
