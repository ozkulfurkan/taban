// Numune takibi kuralları: kalem doğrulama (çift/numara ve kg), alıcı, durum geçişleri, rapor. Çalıştırma: npm run test:unit
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isReturnOverdue, sampleReport, transition, validateRecipient, validateSampleItems, type ReportSample } from '../../lib/sample-rules';

test('taban üreticisi: numara dağılımından çift toplamı, boş numaralar atılır', () => {
  const r = validateSampleItems([{ productId: 'p1', description: 'Klasik Taban', color: 'Siyah', sizes: { '38': '2', '39': 1, '40': '', '41': 0 } }], false);
  assert.ok(r.ok);
  assert.deepEqual(r.items[0].sizes, { '38': 2, '39': 1 });
  assert.equal(r.items[0].quantity, 3);
  assert.equal(r.items[0].unit, 'çift');
  assert.equal(r.items[0].color, 'Siyah');
});

test('taban üreticisi: numarasız miktar tam sayı olmalı', () => {
  assert.equal(validateSampleItems([{ description: 'X', quantity: '1,5' }], false).ok, false);
  const r = validateSampleItems([{ description: 'X', quantity: '4' }], false);
  assert.ok(r.ok && r.items[0].quantity === 4 && r.items[0].sizes === null);
  assert.equal(validateSampleItems([{ description: 'X', sizes: { '38': '1,5' } }], false).ok, false);
});

test('hammaddeci: kg ondalık (virgül), numara ve renk alınmaz', () => {
  const r = validateSampleItems([{ productId: 'm1', description: 'PU Hammadde', quantity: '2,5', sizes: { '38': 3 }, color: 'Beyaz' }], true);
  assert.ok(r.ok);
  assert.equal(r.items[0].quantity, 2.5);
  assert.equal(r.items[0].unit, 'kg');
  assert.equal(r.items[0].sizes, null);
  assert.equal(r.items[0].color, null);
  const t = validateSampleItems([{ description: 'PU', quantity: '0,1234' }], true);
  assert.ok(t.ok && t.items[0].quantity === 0.123);
});

test('kalem hataları anlaşılır', () => {
  assert.deepEqual(validateSampleItems([], false), { ok: false, error: 'En az bir numune kalemi girin' });
  assert.equal((validateSampleItems([{ quantity: 1 }], false) as any).error, '1. kalem: ürün seçin ya da açıklama yazın');
  assert.equal((validateSampleItems([{ description: 'X', quantity: 0 }], true) as any).error, '1. kalem: kg girin');
  assert.equal((validateSampleItems([{ description: 'X', quantity: 2, unitPrice: '-3' }], false) as any).error, '1. kalem: fiyat geçersiz');
});

test('alıcı: müşteri ya da aday; müşteri seçilince aday bilgisi atılır', () => {
  assert.equal(validateRecipient({}).ok, false);
  assert.deepEqual(validateRecipient({ prospectName: ' Yeni Ayakkabı ', prospectPhone: '0532' }),
    { ok: true, customerId: null, prospectName: 'Yeni Ayakkabı', prospectPhone: '0532', prospectCity: null });
  const r = validateRecipient({ customerId: 'c1', prospectName: 'X' });
  assert.ok(r.ok && r.customerId === 'c1' && r.prospectName === null);
});

test('durum geçişleri', () => {
  const base = { charged: false, stockDeducted: false, returnedAt: null };
  assert.deepEqual(transition({ ...base, status: 'REQUESTED' }, 'send'), { ok: true, to: 'SENT' });
  assert.deepEqual(transition({ ...base, status: 'SENT' }, 'approve'), { ok: true, to: 'APPROVED' });
  assert.deepEqual(transition({ ...base, status: 'APPROVED' }, 'order'), { ok: true, to: 'ORDERED' });
  assert.equal(transition({ ...base, status: 'ORDERED' }, 'send').ok, false);
  assert.equal(transition({ ...base, status: 'CANCELLED' }, 'approve').ok, false);
  // Geri geldi durumu değiştirmez; iki kez işaretlenmez
  assert.deepEqual(transition({ ...base, status: 'REJECTED', stockDeducted: true }, 'return'), { ok: true, to: null });
  assert.equal(transition({ ...base, status: 'REJECTED', returnedAt: new Date() }, 'return').ok, false);
  // Ücretli numune faturayla gitti: geri dönüş ve iptal fatura üzerinden
  assert.equal(transition({ ...base, status: 'SENT', charged: true }, 'return').ok, false);
  assert.equal(transition({ ...base, status: 'SENT', charged: true }, 'cancel').ok, false);
  assert.deepEqual(transition({ ...base, status: 'PREPARING', charged: true }, 'cancel'), { ok: true, to: 'CANCELLED' });
});

test('iade gecikmesi', () => {
  const now = new Date('2026-12-10T10:00:00Z');
  const s = { returnExpected: true, dueBackAt: new Date('2026-12-09'), returnedAt: null, status: 'SENT' };
  assert.equal(isReturnOverdue(s, now), true);
  assert.equal(isReturnOverdue({ ...s, returnedAt: new Date() }, now), false);
  assert.equal(isReturnOverdue({ ...s, returnExpected: false }, now), false);
  assert.equal(isReturnOverdue({ ...s, dueBackAt: new Date('2026-12-11') }, now), false);
});

const sample = (o: Partial<ReportSample>): ReportSample => ({
  id: Math.random().toString(36), status: 'SENT', sentAt: '2026-11-01T09:00:00Z', requestedAt: '2026-10-30T09:00:00Z',
  customerId: 'c1', customerName: 'Demir Ayakkabı', converted: false, firstOrderAt: null,
  items: [{ productId: 'p1', description: 'Klasik', quantity: 3, unit: 'çift', unitCost: 10 }], ...o,
});

test('rapor: müşteri bazında dönüş oranı, ortalama gün, bekleyen ayrı sayılır', () => {
  const rows = sampleReport([
    sample({ converted: true, firstOrderAt: '2026-11-11T09:00:00Z' }),
    sample({}),
    sample({ status: 'REQUESTED', sentAt: null }),
    sample({ status: 'CANCELLED' }),
    sample({ customerId: null, customerName: 'Aday Firma', items: [{ productId: 'p2', description: 'Spor', quantity: 2, unit: 'çift', unitCost: null }] }),
  ], 'customer');
  const demir = rows.find(r => r.label === 'Demir Ayakkabı')!;
  assert.equal(demir.sent, 2);
  assert.equal(demir.waiting, 1);
  assert.equal(demir.converted, 1);
  assert.equal(demir.rate, 50);
  assert.equal(demir.avgDaysToOrder, 10);
  assert.equal(demir.quantity, 6);
  assert.equal(demir.cost, 60);
  assert.equal(rows.find(r => r.label === 'Aday Firma')!.sent, 1);
});

test('rapor: ürün bazında aynı numunedeki aynı ürün bir kez sayılır; kg ondalık korunur', () => {
  const rows = sampleReport([
    sample({ items: [
      { productId: 'm1', description: 'PU', quantity: 1.25, unit: 'kg', unitCost: 4 },
      { productId: 'm1', description: 'PU', quantity: 0.5, unit: 'kg', unitCost: 4 },
      { productId: 'm2', description: 'TPR', quantity: 2, unit: 'kg', unitCost: null },
    ], converted: true, firstOrderAt: '2026-11-03T09:00:00Z' }),
  ], 'product');
  const pu = rows.find(r => r.key === 'm1')!;
  assert.equal(pu.sent, 1);
  assert.equal(pu.quantity, 1.75);
  assert.equal(pu.cost, 7);
  assert.equal(pu.rate, 100);
  assert.equal(rows.find(r => r.key === 'm2')!.quantity, 2);
});

test('rapor: ay bazında Türkiye saatine göre gruplar', () => {
  const rows = sampleReport([sample({ sentAt: '2026-11-30T22:30:00Z' }), sample({ sentAt: '2026-11-15T09:00:00Z' })], 'month');
  assert.deepEqual(rows.map(r => [r.key, r.sent]), [['2026-12', 1], ['2026-11', 1]]);
});
