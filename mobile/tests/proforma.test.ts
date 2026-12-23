import assert from 'node:assert/strict';
import { test } from 'node:test';
import { proformaBody, proformaEdit, proformaLines, proformaTerms, type ProformaDetail } from '../src/core/proforma';

const p: ProformaDetail = {
  id: 'p1', no: 'PRF-2026-0001', customerId: 'c1', date: '2026-12-22T22:30:00.000Z', validUntil: '2027-01-06T21:00:00.000Z', currency: 'USD',
  items: [
    { productId: 'u1', code: 'T-1', description: 'Taban', quantity: 1250.5, unit: 'çift', unitPrice: 3.2575, discount: 10, total: 0, notes: 'Numune', sizes: { 38: 2 }, partVariantsData: [{ a: 1 }] },
    { productId: null, code: null, description: 'Kalıp', quantity: 1, unit: null, unitPrice: 100, discount: 0, total: 100, notes: null },
  ],
  subtotal: 0, vatRate: 20, vatAmount: 0, total: 0, language: 'en', paymentTerms: 'Peşin', deliveryTerms: null, notes: null, invoiceId: null,
  customer: { id: 'c1', name: 'M', email: null }, invoice: null,
};

test('günler İstanbul gününe göre forma gelir (telefonun saat dilimi kaydırmaz)', () => {
  assert.equal(proformaEdit(p).date, '2026-12-23');
  assert.equal(proformaTerms(p).validUntil, '2027-01-07');
});

test('düzenle ve kaydet: miktar, dört haneli fiyat, numara dağılımı, bileşen ve kalem notu korunur', () => {
  const e = proformaEdit(p);
  const b = proformaBody({ customerId: 'c1', currency: 'USD', date: e.date, vatRate: e.vatRate, notes: e.notes, lines: e.lines, terms: proformaTerms(p) });
  assert.deepEqual(b.items[0], { description: 'Taban', productId: 'u1', quantity: 1250.5, unitPrice: 3.2575, discount: 10, sizes: { 38: 2 }, partVariantsData: [{ a: 1 }], notes: 'Numune' });
  assert.deepEqual(b.items[1], { description: 'Kalıp', productId: null, quantity: 1, unitPrice: 100, discount: 0 });
  assert.equal(b.validUntil, '2027-01-07');
  assert.equal(b.language, 'en');
});

test('süresiz proforma null gider; ürünü silinmiş kalem serbest kalem olur', () => {
  const b = proformaBody({ customerId: 'c1', currency: 'USD', date: '2026-12-23', vatRate: 0, notes: ' ', lines: proformaLines(p.items), terms: { ...proformaTerms(p), validUntil: '' } });
  assert.equal(b.validUntil, null);
  assert.equal(b.notes, null);
  assert.equal(proformaLines(p.items)[1].type, 'free');
});
