import { test } from 'node:test';
import assert from 'node:assert/strict';
import { orderItemProductIds, rankRecent, recentFirst } from '../../lib/recent-products';
import { riskStatus } from '../../lib/money';
import { reminderBucket, reminderDayKey, reminderDueDate, reminderIsDue, reminderPushBody, reminderUrl } from '../../lib/reminder-day';
import { webUrlOf } from '../../lib/notification-link';

test('rankRecent: ürün başına son tarih ve adet, en yeni önce, boş ürün atlanır', () => {
  const r = rankRecent([
    { productId: 'a', date: '2026-10-01' },
    { productId: 'b', date: '2026-12-01' },
    { productId: 'a', date: '2026-11-15' },
    { productId: null, date: '2026-12-10' },
    { productId: 'c', date: 'geçersiz' },
  ]);
  assert.deepEqual(r.map(x => [x.productId, x.count]), [['b', 1], ['a', 2]]);
  assert.equal(r[1].lastDate.slice(0, 10), '2026-11-15');
  assert.equal(rankRecent([{ productId: 'a', date: '2026-01-01' }, { productId: 'b', date: '2026-01-02' }], 1).length, 1);
});

test('recentFirst: son alınanlar önce, kalanların sırası korunur', () => {
  const items = ['x', 'a', 'y', 'b', 'z'];
  const recent = [{ productId: 'b', lastDate: '', count: 1 }, { productId: 'a', lastDate: '', count: 1 }];
  assert.deepEqual(recentFirst(items, recent, s => s), ['b', 'a', 'x', 'y', 'z']);
  assert.deepEqual(recentFirst(items, [], s => s), items);
});

test('orderItemProductIds: sipariş JSON satırlarından ürün kimlikleri', () => {
  assert.deepEqual(orderItemProductIds([{ productId: 'p1' }, { productId: '' }, {}, null, { productId: 'p2' }]), ['p1', 'p2']);
  assert.deepEqual(orderItemProductIds(null), []);
});

test('riskStatus: limit yok / normal / %90 yakın / aşım', () => {
  assert.equal(riskStatus(null, 500).level, 'none');
  assert.equal(riskStatus(0, 500).level, 'none');
  assert.equal(riskStatus(1000, 500).level, 'ok');
  assert.equal(riskStatus(1000, 850, 50).level, 'near');
  const o = riskStatus(1000, 900, 224);
  assert.equal(o.level, 'over');
  assert.equal(o.total, 1124);
  assert.equal(o.over, 124);
  assert.equal(riskStatus(1000, 1000).level, 'near');
});

test('reminderDueDate: gün TR öğlen olarak saklanır, geçersiz tarih null', () => {
  assert.equal(reminderDueDate('2026-12-24')!.toISOString(), '2026-12-24T09:00:00.000Z');
  assert.equal(reminderDueDate('2026-02-30'), null);
  assert.equal(reminderDueDate('24.12.2026'), null);
  assert.equal(reminderDueDate(5), null);
  assert.equal(reminderDayKey(reminderDueDate('2026-01-01')!), '2026-01-01');
});

test('reminderBucket ve reminderIsDue: TR günü sınırı', () => {
  // TR 19.12.2026 00:30 = UTC 18.12 21:30
  const now = new Date('2026-12-18T21:30:00Z');
  assert.equal(reminderBucket(reminderDueDate('2026-12-18')!, now), 'overdue');
  assert.equal(reminderBucket(reminderDueDate('2026-12-19')!, now), 'today');
  assert.equal(reminderBucket(reminderDueDate('2026-12-26')!, now), 'week');
  assert.equal(reminderBucket(reminderDueDate('2026-12-27')!, now), 'later');
  const today = { dueDate: reminderDueDate('2026-12-19')! };
  assert.equal(reminderIsDue(today, now), true);
  assert.equal(reminderIsDue({ ...today, notifiedAt: now }, now), false);
  assert.equal(reminderIsDue({ ...today, doneAt: now }, now), false);
  assert.equal(reminderIsDue({ dueDate: reminderDueDate('2026-12-20')! }, now), false);
});

test('reminderPushBody ve bildirim bağlantısı', () => {
  assert.equal(reminderPushBody({ partyName: 'Yıldız Spor', amount: 12500, currency: 'TRY', note: 'Arayacak' }), 'Yıldız Spor: 12.500,00 TRY ödeme sözü — Arayacak');
  assert.equal(reminderPushBody({ partyName: 'Yıldız Spor', note: 'Ara' }), 'Yıldız Spor — Ara');
  assert.equal(reminderPushBody({ note: 'Genel' }), 'Genel');
  assert.equal(reminderUrl({ customerId: 'c1' }), '/cariler/customer/c1');
  assert.equal(reminderUrl({ supplierId: 's1' }), '/cariler/supplier/s1');
  assert.equal(reminderUrl({}), undefined);
  assert.equal(webUrlOf('/cariler/customer/c1', false), '/customers/c1');
  assert.equal(webUrlOf('/cariler/supplier/s1', false), '/suppliers/s1');
  assert.equal(webUrlOf('/cariler/customer/c1', true), null);
});

import { copyInvoiceItems, copyNotice } from '../../lib/invoice-copy';

test('copyInvoiceItems: aynı döviz fiyat korunur, farklı dövizde kurla çevrilir, özel fiyat önce', () => {
  const items = [
    { productId: 'p1', description: 'Taban A', quantity: 100, unitPrice: 2.5, sizes: { '40': 50, '41': 50 } },
    { productId: 'p2', description: 'Taban B', quantity: 10, unitPrice: 3 },
    { productId: null, description: 'Nakliye', quantity: 1, unitPrice: 10 },
  ];
  const same = copyInvoiceItems(items, { from: 'USD', to: 'USD', rates: {} });
  assert.deepEqual(same.items.map(i => i.unitPrice), [2.5, 3, 10]);
  assert.equal(same.converted, false);
  assert.deepEqual(same.items[0].sizes, { '40': 50, '41': 50 });

  const cross = copyInvoiceItems(items, { from: 'USD', to: 'TRY', rates: { usd: 40 }, special: { p2: { unitPrice: 115, currency: 'TRY' } } });
  assert.deepEqual(cross.items.map(i => i.unitPrice), [100, 115, 400]);
  assert.equal(cross.converted, true);
  assert.equal(cross.special, true);
  assert.match(copyNotice(cross, 'USD', 'TRY')!, /USD → TRY güncel kurla/);

  const noRate = copyInvoiceItems(items, { from: 'EUR', to: 'TRY', rates: {} });
  assert.equal(noRate.missing, true);
  assert.equal(noRate.items[0].unitPrice, null);
  assert.equal(copyNotice({ converted: false, missing: false, special: false }, 'TRY', 'TRY'), undefined);
});

import { parseRiskLimit } from '../../lib/money';

test('parseRiskLimit: binlik noktalı giriş, boş = limit yok, negatif hata', () => {
  assert.equal(parseRiskLimit('100.000'), 100000);
  assert.equal(parseRiskLimit('1.250.000,50'), 1250000.5);
  assert.equal(parseRiskLimit('2500,75'), 2500.75);
  assert.equal(parseRiskLimit(75000), 75000);
  assert.equal(parseRiskLimit(''), null);
  assert.equal(parseRiskLimit(null), null);
  assert.equal(parseRiskLimit('0'), null);
  assert.equal(parseRiskLimit('-5'), undefined);
  assert.equal(parseRiskLimit('abc'), undefined);
});

import { parseLargeAmount } from '../../lib/money';

test('parseLargeAmount: binlik noktalı tutar', () => {
  assert.equal(parseLargeAmount('12.500'), 12500);
  assert.equal(parseLargeAmount('12.500,25'), 12500.25);
  assert.equal(parseLargeAmount('12,5'), 12.5);
  assert.equal(parseLargeAmount(12500), 12500);
});
