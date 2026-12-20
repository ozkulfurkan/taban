import { chromium } from 'playwright';
import { writeFileSync } from 'fs';
import { receiptHtml, toReceiptDoc } from '../../lib/receipt-doc';
const B = 'http://localhost:3001';
const O = '/tmp/claude-0/s/180893114248/scratchpad/m15';
const BANKS = ['Akbank', 'Garanti BBVA', 'İş Bankası', 'Yapı Kredi', 'Ziraat Bankası', 'Halkbank', 'VakıfBank', 'QNB Finansbank'];
const DRAWERS = ['Yıldız Ayakkabı Tekstil Sanayi ve Ticaret Limited Şirketi', 'Ahmet Yılmaz', 'Merter Deri Kundura San. Tic. A.Ş.', 'Kaya Spor Ürünleri'];
(async () => {
  const br = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' });
  const ctx = await br.newContext({ viewport: { width: 1400, height: 1000 } });
  await ctx.addInitScript("localStorage.setItem('whats_new_v20260510','1')");
  const p = await ctx.newPage();
  await p.goto(B + '/login'); await p.fill('input[type=email]', 'test@solecost.com'); await p.fill('input[type=password]', 'Test123456');
  await p.click('button[type=submit]'); await p.waitForURL(/dashboard/);
  const R = Date.now().toString(36).slice(-5).toUpperCase();
  const mkCheques = async (tag: string) => {
    const ids: string[] = [];
    for (let i = 0; i < 15; i++) {
      const r = await p.request.post(B + '/api/cek', { data: {
        lineNo: `${tag}${R}${i}`, customerId: 'cust-1', borclu: DRAWERS[i % 4], cekSahibi: DRAWERS[(i + 1) % 4], islem: 'Müşteriden Alınan Çek Kaydı',
        islemTarihi: '2026-12-20', vadesi: `2027-${String((i % 12) + 1).padStart(2, '0')}-15`, tutar: 12500 + i * 1375.5, currency: 'TRY',
        seriNo: `${tag}${R}${String(i + 1).padStart(3, '0')}`, bankasi: BANKS[i % BANKS.length],
      } });
      if (!r.ok()) throw new Error(await r.text());
      ids.push((await r.json()).id);
    }
    return ids;
  };
  const A = await mkCheques('T');
  // Arayüz: bekleyenler + makbuz kes penceresi (15+ satır)
  await p.goto(B + '/customers/cust-1/odemeler'); await p.waitForSelector('[data-testid=pending-row]');
  await p.screenshot({ path: `${O}/ui-makbuzlar-masaustu.png`, fullPage: true });
  await p.getByTestId('pending-issue-all').click(); await p.waitForTimeout(1200);
  await p.screenshot({ path: `${O}/ui-makbuz-kes-penceresi.png` });
  await p.keyboard.press('Escape');

  const tah = await (await p.request.post(B + '/api/receipts', { data: { type: 'TAHSILAT', customerId: 'cust-1', cekIds: A, notes: '15 çekli tahsilat makbuzu sayfa düzeni denemesi' } })).json();
  const Bc = await mkCheques('D');
  const bulkS = await p.request.post(B + '/api/cek/bulk', { data: { action: 'supplier', ids: Bc, supplierId: 'supp-1', date: '2026-12-20', note: `ted ${R}`, items: Bc.map((id, i) => ({ id, amount: Math.round((12500 + i * 1375.5) / 35 * 100) / 100 })) } });
  if (!bulkS.ok()) throw new Error(await bulkS.text());
  const cekB = (await (await p.request.get(B + '/api/cek?supplierId=supp-1&all=true')).json()).cekler.filter((c: any) => Bc.includes(c.id));
  const ted = await (await p.request.post(B + '/api/receipts', { data: { type: 'TEDIYE', supplierId: 'supp-1', paymentIds: cekB.map((c: any) => c.paymentId) } })).json();
  const C = await mkCheques('I');
  const ret = await (await p.request.post(B + '/api/cek/bulk', { data: { action: 'return', ids: C, date: '2026-12-20', note: `iade ${R}` } })).json();
  const recs = [['tahsilat', tah], ['tediye', ted], ['cek-iade', ret.receipts?.[0]]] as const;
  for (const [name, r] of recs) {
    if (!r?.id) { console.log(name, 'HATA', JSON.stringify(r).slice(0, 300)); continue; }
    const full = await (await p.request.get(`${B}/api/receipts/${r.id}`)).json();
    const html = receiptHtml(toReceiptDoc(full));
    writeFileSync(`${O}/${name}.html`, html);
    const pg = await br.newPage();
    await pg.setContent(html); await pg.emulateMedia({ media: 'print' });
    writeFileSync(`${O}/${name}-A4.pdf`, await pg.pdf({ format: 'A4', preferCSSPageSize: true }));
    writeFileSync(`${O}/${name}-Letter.pdf`, await pg.pdf({ format: 'Letter' }));
    await pg.close();
    console.log(name, full.no, 'satır', full.lines.length);
  }
  // Mobil
  const m = await br.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, storageState: await ctx.storageState() });
  const mp = await m.newPage();
  for (const [u, f] of [['/customers/cust-1/odemeler', 'ui-makbuzlar-mobil'], ['/makbuzlar', 'ui-makbuzlar-liste-mobil'], ['/suppliers/supp-1/odemeler', 'ui-tedarikci-makbuzlar-mobil']]) {
    await mp.goto(B + u); await mp.waitForTimeout(2500);
    const over: number = await mp.evaluate('document.documentElement.scrollWidth - window.innerWidth');
    console.log('mobil', u, 'taşma', over);
    await mp.screenshot({ path: `${O}/${f}.png`, fullPage: true });
  }
  await br.close();
})();
