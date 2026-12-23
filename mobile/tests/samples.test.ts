import assert from 'node:assert/strict';
import { colorSlots, joinPartColors } from '@shared/part-colors';
import { test } from 'node:test';
import { availableSampleActions, lineQty, sampleBody, sampleQty, sampleTone, sizesText, waitingDays } from '../src/core/samples';

const base = { charged: false, stockDeducted: false };

test('miktar ve numara yazımı', () => {
  assert.equal(sampleQty(3, 'çift'), '3 çift');
  assert.equal(sampleQty(2.5, 'kg'), '2,5 kg');
  assert.equal(sampleQty(1250.1234, 'kg'), '1.250,123 kg');
  assert.equal(sizesText({ '38': 2, '39': 1 }), '38×2, 39×1');
  assert.equal(sizesText(null), '');
});

test('düğmeler sunucu kurallarıyla aynı', () => {
  assert.deepEqual(availableSampleActions({ ...base, status: 'REQUESTED' }).map(a => a.action), ['prepare', 'send', 'cancel']);
  assert.deepEqual(availableSampleActions({ ...base, status: 'SENT' }).map(a => a.action), ['approve', 'reject', 'cancel']);
  // Numunenin iade adımı yok; ücretli numune gönderildikten sonra iptal de yok (iade faturası)
  assert.deepEqual(availableSampleActions({ ...base, status: 'SENT', charged: true }).map(a => a.action), ['approve', 'reject']);
  assert.deepEqual(availableSampleActions({ ...base, status: 'CANCELLED' }).map(a => a.action), ['reopen']);
  assert.equal(sampleTone('ORDERED'), 'success');
  assert.equal(sampleTone('REQUESTED'), 'warning');
});

test('bekleme günü yalnız açık numunede', () => {
  const now = new Date('2026-12-10T10:00:00Z');
  assert.equal(waitingDays({ status: 'SENT', sentAt: '2026-12-03T09:00:00Z', requestedAt: '2026-12-01T09:00:00Z' }, now), 7);
  assert.equal(waitingDays({ status: 'REQUESTED', sentAt: null, requestedAt: '2026-12-08T09:00:00Z' }, now), 2);
  assert.equal(waitingDays({ status: 'ORDERED', sentAt: '2026-12-03T09:00:00Z', requestedAt: '2026-12-01T09:00:00Z' }, now), null);
});

test('kalem miktarı: tabancıda numara toplamı, hammaddecide kg', () => {
  const l = { productId: 'p1', description: '', color: 'Siyah', sizes: { '38': '2', '39': '1', '40': '' }, qty: '' };
  assert.equal(lineQty(l, false), 3);
  assert.equal(lineQty({ ...l, sizes: {}, qty: '2,5' }, true), 2.5);
  assert.equal(lineQty({ ...l, qty: '1.250,5' }, true), 1250.5); // hammaddecide numara yok sayılır
});

test('gövde: numara varsa miktar gönderilmez; adayda ücretli kapalı; hammaddecide numara ve renk yok', () => {
  const lines = [{ productId: 'p1', description: '', color: ' Siyah ', sizes: { '38': '2', '39': '0' }, qty: '' }];
  const b = sampleBody({ customerId: 'c1', prospectName: 'x', prospectPhone: '', material: false, lines, deductStock: true, charged: true, notes: ' ', sendNow: true });
  assert.deepEqual(b.items[0], { productId: 'p1', description: '', color: 'Siyah', sizes: { '38': 2 }, quantity: undefined });
  assert.equal(b.prospectName, null);
  assert.equal(b.charged, true);
  assert.ok(!('dueBackAt' in b) && !('returnExpected' in b));
  assert.equal(b.notes, null);
  const a = sampleBody({ customerId: null, prospectName: ' Aday ', prospectPhone: '0500', material: true, lines: [{ ...lines[0], qty: '2,5' }], deductStock: true, charged: true, notes: '', sendNow: false });
  assert.equal(a.prospectName, 'Aday');
  assert.equal(a.charged, false);
  assert.deepEqual(a.items[0], { productId: 'p1', description: '', color: null, sizes: null, quantity: 2.5 });
});

test('parça renkleri web ile aynı metin', () => {
  const slots = colorSlots({ parts: [{ name: '1.RENK', sortOrder: 0 }, { name: '2.RENK', sortOrder: 1 }] });
  assert.deepEqual(slots, ['1.RENK', '2.RENK']);
  const lines = [{ productId: 'p1', description: '', color: joinPartColors(slots, ['Siyah', 'Beyaz']), sizes: { '38': '1' }, qty: '' }];
  const b = sampleBody({ customerId: 'c1', prospectName: '', prospectPhone: '', material: false, lines, deductStock: true, charged: false, notes: '', sendNow: false });
  assert.equal(b.items[0].color, '1.RENK: Siyah / 2.RENK: Beyaz');
  assert.deepEqual(colorSlots({ parts: [{ name: 'Taban' }] }), []);
});

test('G-78: bedensiz kalem miktarla gider, rengi korunur', () => {
  const l = { productId: 'k', description: '', color: 'Mavi', sizes: { '38': '2' }, qty: '1,5' };
  const b = sampleBody({ customerId: 'c', prospectName: '', prospectPhone: '', material: false, sizedOf: () => false, lines: [l], deductStock: true, charged: false, notes: '', sendNow: false });
  assert.deepEqual(b.items[0], { productId: 'k', description: '', color: 'Mavi', sizes: null, quantity: 1.5 });
});
