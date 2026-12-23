import { test } from 'node:test';
import assert from 'node:assert/strict';
import { defaultProformaLang, defaultValidUntil, proformaLang, proformaSizes, proformaState, proformaUnit, PROFORMA_TEXT } from '../../lib/proforma';
import { countryEn, proformaPdf } from '../../lib/proforma-pdf';

test('durum: geçerlilik günü dahil açık, ertesi gün süresi dolmuş, satışa bağlıysa çevrilmiş', () => {
  const validUntil = '2026-12-31T21:00:00.000Z'; // İstanbul'da 01.01.2027
  assert.equal(proformaState({ validUntil }, new Date('2027-01-01T20:59:00Z')), 'OPEN');
  assert.equal(proformaState({ validUntil }, new Date('2027-01-01T21:01:00Z')), 'EXPIRED');
  assert.equal(proformaState({ validUntil: null }, new Date('2030-01-01')), 'OPEN');
  assert.equal(proformaState({ validUntil, invoiceId: 'x' }, new Date('2030-01-01')), 'CONVERTED');
});

test('varsayılan geçerlilik 15 gün; ay ve yıl geçişi', () => {
  assert.equal(defaultValidUntil('2026-12-23'), '2027-01-07');
  assert.equal(defaultValidUntil('2028-02-20'), '2028-03-06');
  assert.equal(defaultValidUntil('bozuk'), '');
});

test('dil, birim, numara ve ülke', () => {
  assert.equal(defaultProformaLang({ isForeign: true }), 'en');
  assert.equal(defaultProformaLang(null), 'tr');
  assert.equal(proformaLang('de'), 'tr');
  assert.equal(proformaUnit('Çift', 'en'), 'pairs');
  assert.equal(proformaUnit('çift', 'tr'), 'çift');
  assert.equal(proformaUnit('fıçı', 'en'), 'fıçı');
  assert.equal(proformaSizes({ 40: 2, 9: 1, 38: 0 }), '9: 1 · 40: 2');
  assert.equal(countryEn('Almanya'), 'Germany');
  assert.equal(countryEn('Bilinmeyen Ülke'), 'Bilinmeyen Ülke');
  assert.deepEqual(Object.keys(PROFORMA_TEXT.en), Object.keys(PROFORMA_TEXT.tr));
});

test('PDF: 0, 1 ve 60 kalemle üretilir; bozuk logo ve banka bilgisi engellemez', async () => {
  const item = { productId: null, code: 'T-1', description: 'Çiğdem Şık Taban İĞÜŞÖÇ ığüşöç', quantity: 2, unit: 'çift', unitPrice: 10, discount: 5, total: 19, notes: null };
  for (const n of [0, 1, 60]) {
    const pdf = await proformaPdf({
      lang: n === 1 ? 'en' : 'tr', company: { name: 'Örnek', logoUrl: 'data:image/png;base64,AAAA', bankInfo: '{bozuk' },
      proforma: { no: 'PRF-2026-0001', date: new Date(), currency: 'USD', items: Array(n).fill(item), subtotal: 19 * n, vatRate: 20, vatAmount: 3.8 * n, total: 22.8 * n, notes: 'Not '.repeat(400), customer: { name: 'Müşteri' } },
    });
    assert.equal(pdf.subarray(0, 5).toString(), '%PDF-');
  }
});
