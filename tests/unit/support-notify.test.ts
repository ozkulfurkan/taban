// Destek talebi bildirimi: adres ayrıştırma ve e-posta şablonu. Çalıştırma: npm run test:unit
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseEmails, ticketMailHtml, ticketMailSubject, ticketMailText, SUPPORT_NOTIFY_MAX } from '../../lib/support-notify';

test('adresler virgül, noktalı virgül, boşluk ve satır sonuyla ayrılır; tekrarlar ve büyük harf temizlenir', () => {
  const r = parseEmails(' Destek@Example.test, ikinci@example.test;\nucuncu@example.test  destek@example.test\n\n');
  assert.deepEqual(r.emails, ['destek@example.test', 'ikinci@example.test', 'ucuncu@example.test']);
  assert.deepEqual(r.invalid, []);
  assert.equal(r.tooMany, false);
  assert.deepEqual(parseEmails(['a@example.test', 'b@example.test']).emails, ['a@example.test', 'b@example.test']);
  assert.deepEqual(parseEmails('').emails, []);
  assert.deepEqual(parseEmails(null).emails, []);
});

test('geçersiz adresler ayrı listelenir; sınır aşımı işaretlenir', () => {
  const r = parseEmails('iyi@example.test, kotu-adres, @eksik.test');
  assert.deepEqual(r.emails, ['iyi@example.test']);
  assert.deepEqual(r.invalid, ['kotu-adres', '@eksik.test']);
  const many = Array.from({ length: SUPPORT_NOTIFY_MAX + 1 }, (_, i) => `k${i}@example.test`).join(',');
  assert.equal(parseEmails(many).tooMany, true);
});

const t = {
  id: 'abc123', ticketNo: 'TKT-2026-0012', type: 'BUG', priority: 'KRITIK', title: 'Fatura <kaydedilmiyor>',
  description: 'Satırlar\n"silindi" & kayboldu', module: 'Ön Muhasebe', pageUrl: '/invoices/new',
  companyName: 'Örnek & Taban', userName: 'Ayşe', userEmail: 'ayse@example.test',
};

test('konu talep no, öncelik ve başlıktan oluşur', () => {
  assert.equal(ticketMailSubject(t), '[Destek] TKT-2026-0012 · Kritik · Fatura <kaydedilmiyor>');
});

test('HTML kaçışlı; kritik vurgulu; talep bağlantısı ve tüm alanlar var', () => {
  const h = ticketMailHtml(t);
  assert.ok(!h.includes('<kaydedilmiyor>'));
  assert.ok(h.includes('Fatura &lt;kaydedilmiyor&gt;'));
  assert.ok(h.includes('Örnek &amp; Taban'));
  assert.ok(h.includes('&quot;silindi&quot; &amp; kayboldu'));
  assert.ok(h.includes('Kritik'));
  assert.ok(h.includes('#B91C1C'));
  assert.ok(/href="https?:\/\/[^"]+\/destek-merkezi\/talep\/abc123"/.test(h));
  for (const s of ['TKT-2026-0012', 'Hata bildirimi', 'Ön Muhasebe', '/invoices/new', 'ayse@example.test']) assert.ok(h.includes(s), s);
  assert.ok(!ticketMailHtml({ ...t, priority: 'ORTA' }).includes('#B91C1C'));
});

test('düz metin sürümü açıklama ve bağlantıyı içerir', () => {
  const x = ticketMailText(t);
  assert.ok(x.includes('Firma: Örnek & Taban'));
  assert.ok(x.includes('"silindi" & kayboldu'));
  assert.ok(x.includes('/destek-merkezi/talep/abc123'));
});
