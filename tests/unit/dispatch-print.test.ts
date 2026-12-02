// Sevk fişi şablonu: kâğıt ölçüsü, sayfa bölme, toplamlar, fiyat gizleme, matbu form ve kaçış. Çalıştırma: npm run test:unit
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calibrationHtml, dispatchPrintHtml, dispatchPrintInput, dispatchTotals, normalizePrintConfig, paginate } from '../../lib/dispatch-print-html';
import { convertCurrency } from '../../lib/dispatch-prices';

const input = (n: number, price: number | null = 10) => ({
  company: { name: 'Firma <A&B>' }, customer: { name: '"Müşteri" <script>x</script>' }, no: 'SVK-2026-0001', date: '2026-12-01',
  vatRate: 20, currency: 'TRY',
  lines: Array.from({ length: n }, (_, i) => ({ code: `K${i + 1}`, name: `Ürün ${i + 1}`, unit: 'çift', qty: 2, unitPrice: price })),
});

test('kâğıt ölçüsü: hazır ölçü ayarı ezer, özel ölçü ve sınırlar uygulanır', () => {
  assert.deepEqual([normalizePrintConfig({ paper: 'CF240x140', widthMm: 10 }).widthMm, normalizePrintConfig({ paper: 'CF240x140' }).heightMm], [240, 140]);
  const c = normalizePrintConfig({ paper: 'CUSTOM', widthMm: 9999, heightMm: 120, fontSizePt: 1, copies: 0 });
  assert.deepEqual([c.widthMm, c.heightMm, c.fontSizePt, c.copies], [420, 120, 6, 1]);
  // Sürekli form (eni > boyu): ölçü yazıcıdaki formdan, yön dikey kalır (fiş 90° dönmez)
  const cf = dispatchPrintHtml(input(1), { paper: 'CF240x140' });
  assert.match(cf, /@page \{ margin: 0; \}/);
  assert.doesNotMatch(cf, /size: 240mm 140mm/);
  assert.match(cf, /\.page \{ position: relative; width: 240mm; height: 140mm;/);
  assert.match(dispatchPrintHtml(input(1), { paper: 'A4' }), /@page \{ size: 210mm 297mm; margin: 0; \}/);
});

test('toplamlar: fiyatı olmayan satır toplama girmez ve işaretlenir', () => {
  const t = dispatchTotals([{ name: 'a', qty: 3, unitPrice: 10 }, { name: 'b', qty: 2, unitPrice: null }], 20);
  assert.deepEqual([t.subtotal, t.vat, t.total, t.missingPrice], [30, 6, 36, true]);
});

test('sayfa bölme ve kopya: 45 kalem / 20 → 3 sayfa, 2 kopya → 6 sayfa', () => {
  assert.equal(paginate([...Array(45)], 20).length, 3);
  const html = dispatchPrintHtml(input(45), { maxLines: 20, copies: 2 });
  assert.equal((html.match(/class="page"/g) ?? []).length, 6);
  assert.match(html, /Sayfa 1\/3/);
});

test('fiyat gösterimi kapalıyken fiyat ve tutar basılmaz', () => {
  const off = dispatchPrintHtml(input(2, 95), { showPrices: false });
  assert.ok(!off.includes('95,00') && !off.includes('Genel toplam'));
  const on = dispatchPrintHtml(input(2, 95), { showPrices: true });
  assert.ok(on.includes('95,00') && on.includes('Genel toplam') && on.includes('456,00')); // 2×2×95=380 + %20
});

test('matbu form: değerler verilen mm konumlarına basılır; başlık ve tablo basılmaz', () => {
  const html = dispatchPrintHtml(input(1), { mode: 'preprinted', fieldPositions: { customer: { x: 33, y: 44 } } });
  assert.match(html, /left:33mm;top:44mm">&quot;Müşteri&quot;/);
  assert.ok(!html.includes('SEVK FİŞİ'));
});

test('kaçış: firma ve müşteri adı HTML olarak çalışmaz', () => {
  const html = dispatchPrintHtml(input(1), {});
  assert.ok(html.includes('Firma &lt;A&amp;B&gt;') && !html.includes('<script>x'));
  assert.match(calibrationHtml({ paper: 'A5' }), /148 × 210 mm/);
});

test('kur çevirisi: USD → TRY ve TRY → EUR', () => {
  const r = { usdToTry: 40, eurToTry: 45 };
  assert.equal(convertCurrency(2.5, 'USD', 'TRY', r), 100);
  assert.equal(convertCurrency(90, 'TRY', 'EUR', r), 2);
  assert.ok(Number.isNaN(convertCurrency(1, 'GBP', 'TRY', r)));
});

test('numara numara sevk: düz kâğıtta numara/adet tablosu, sayfa bölmede 2 satır sayılır', () => {
  const d = { ...input(1), lines: [{ code: 'TB', name: 'Taban', unit: 'çift', qty: 50, unitPrice: 10, sizes: { '40': 10, '38': 10, '39': 30 } }] };
  const html = dispatchPrintHtml(d, { paper: 'A4' });
  assert.match(html, /data-sizes="1"/);
  // Numaralar sıralı, adetler altında
  assert.match(html, /<b>38<\/b>[\s\S]*<b>39<\/b>[\s\S]*<b>40<\/b>/);
  assert.match(html, />Adet<\/td>[\s\S]*>10<\/td>[\s\S]*>30<\/td>[\s\S]*>10<\/td>/);
  assert.doesNotMatch(html, /Taban \(38/);
  // 3 numaralı kalem, sayfa başına 4 satır → 2 sayfa
  const many = { ...input(3), lines: input(3).lines.map(l => ({ ...l, sizes: { '38': 1 } })) };
  assert.equal((dispatchPrintHtml(many, { maxLines: 4 }).match(/class="page"/g) ?? []).length, 2);
  // Matbu formda sabit satır: tek satır metin kalır
  assert.match(dispatchPrintHtml(d, { mode: 'preprinted' }), /Taban \(38/);
});

test('yazdırma girdisi: API sevk fişindeki numara dağılımı korunur ve tabloya basılır', () => {
  const api = { company: { name: 'F' }, customer: { name: 'M' }, no: 'SVK-1', date: '2026-12-02',
    lines: [{ code: 'TB', name: 'Taban', unit: 'çift', qty: 20, unitPrice: null, sizes: { '38': 10, '39': 10 } }, { code: 'X', name: 'Diğer', unit: 'adet', qty: 1, sizes: [] }] };
  const input = dispatchPrintInput(api);
  assert.deepEqual(input.lines.map(l => l.sizes), [{ '38': 10, '39': 10 }, null]);
  assert.match(dispatchPrintHtml(input, { paper: 'A5' }), /data-sizes="1"[\s\S]*Numara/);
});

test('renk: fişte "Ad · Renk", yazdırma girdisi rengi korur', () => {
  const input = dispatchPrintInput({ company: { name: 'F' }, customer: { name: 'M' }, no: 'S', date: '2026-12-02',
    lines: [{ code: 'TB', name: 'Taban', unit: 'çift', qty: 2, color: 'Siyah', sizes: { '40': 2 } }, { name: 'Terlik', qty: 1, color: 'Mavi' }] });
  assert.deepEqual(input.lines.map(l => l.color), ['Siyah', 'Mavi']);
  const html = dispatchPrintHtml(input, { paper: 'A5' });
  assert.match(html, /Taban · Siyah/);
  assert.match(html, /Terlik · Mavi/);
  assert.match(dispatchPrintHtml(input, { mode: 'preprinted' }), /Taban · Siyah \(40/);
});
