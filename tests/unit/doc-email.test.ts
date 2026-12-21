// Belge e-postası şablonu ve sunucuda PDF üretimi. Çalıştırma: npm run test:unit
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { docEmailHtml, docEmailSubject, docEmailText, type DocEmailInput } from '../../lib/doc-email';
import { statementPdfDoc } from '../../lib/statement-export';
import { invoicePdfDoc } from '../../lib/invoice-pdf';

const input: DocEmailInput = {
  company: { name: 'Örnek <Taban> & Co', phone: '0212 000 00 00', email: 'satis@example.test', address: 'İstanbul' },
  partyName: 'Müşteri "A" <script>',
  title: 'Hesap Ekstresi',
  subtitle: '01.12.2026 – 21.12.2026',
  summary: [['Toplam Borç', '1.180,00 TRY'], ['Bakiye', '590,00 TRY', true]],
  filename: 'ekstre.pdf',
};

test('konu firma, başlık ve alt başlıktan oluşur', () => {
  assert.equal(docEmailSubject(input), 'Örnek <Taban> & Co — Hesap Ekstresi 01.12.2026 – 21.12.2026');
});

test('HTML kullanıcı verisini kaçışlar; özet, ek adı ve SoleCost tanıtımı vardır', () => {
  const h = docEmailHtml(input);
  assert.ok(!h.includes('<script>'));
  assert.ok(h.includes('Müşteri &quot;A&quot; &lt;script&gt;'));
  assert.ok(h.includes('Örnek &lt;Taban&gt; &amp; Co'));
  assert.ok(h.includes('1.180,00 TRY') && h.includes('590,00 TRY'));
  assert.ok(h.includes('ekstre.pdf'));
  assert.ok(h.includes('href="https://www.solecost.com'));
  assert.ok(h.includes('SoleCost'));
  assert.ok(h.includes('satis@example.test'));
});

test('düz metin sürümü özet ve tanıtım bağlantısını içerir', () => {
  const t = docEmailText(input);
  assert.ok(t.includes('Sayın Müşteri "A" <script>'));
  assert.ok(t.includes('Bakiye: 590,00 TRY'));
  assert.ok(t.includes('https://www.solecost.com'));
});

const pdfHead = (doc: any) => Buffer.from(doc.output('arraybuffer')).subarray(0, 5).toString('latin1');

test('ekstre PDF\'i Node\'da üretilir', async () => {
  const doc = await statementPdfDoc({
    rows: [{ id: 'r1', date: '2026-12-01', hareket: 'Satış Faturası', belgeNo: 'F-1', borc: 1180, alacak: 0, bakiye: 1180 } as any],
    totalBorc: 1180, totalAlacak: 0, lastBalance: 1180,
    partyName: 'Müşteri A', currency: 'TRY', from: '2026-12-01', to: '2026-12-21', detailed: true, color: [37, 99, 235],
    company: { name: 'Örnek Taban', phone: null, address: null },
  } as any);
  assert.equal(pdfHead(doc), '%PDF-');
});

test('fatura PDF\'i Node\'da üretilir', async () => {
  const doc = await invoicePdfDoc({
    invoiceNo: 'F-1', date: '2026-12-01', dueDate: null, currency: 'TRY', isReturn: false,
    subtotal: 1000, vatRate: 18, vatAmount: 180, total: 1180, discount: 0, notes: null,
    customer: { name: 'Müşteri A', taxId: '1234567890' },
    items: [{ description: 'Taban', quantity: 10, unitPrice: 100, discount: 0, total: 1000, product: { code: 'T-1' } }],
  });
  assert.equal(pdfHead(doc), '%PDF-');
});
