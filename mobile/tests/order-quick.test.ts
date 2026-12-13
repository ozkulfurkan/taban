import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DRAFT_MAX_AGE, bump, cartFromOrder, fillRange, lastOrderText, parseDraft, serializeDraft } from '../src/core/order-quick';
import type { CatalogProduct } from '../src/core/portal';

// Sahte katalog: bir çift taban, bir hammadde (kg)
const products: CatalogProduct[] = [
  { id: 'p1', code: 'TB-1', name: 'Deneme Taban', description: null, sizes: ['38', '39', '40', '41'], unit: 'çift', colors: ['Siyah'] },
  { id: 'm1', code: 'PU-1', name: 'Deneme Hammadde', description: null, sizes: [], unit: 'kg' },
];

test('aralık doldurma ve + / −', () => {
  const sizes = ['38', '39', '40', '41'];
  assert.deepEqual(fillRange(sizes, {}, '39', '41', 20), { '39': '20', '40': '20', '41': '20' });
  assert.deepEqual(fillRange(sizes, { '38': '5' }, '40', '39', 3), { '38': '5', '39': '3', '40': '3' });
  assert.deepEqual(fillRange(sizes, {}, '36', '41', 20), {}, 'listede olmayan numara');
  assert.deepEqual(bump({ '40': '1' }, '40', -1), { '40': '' });
  assert.deepEqual(bump({}, '40', 1), { '40': '1' });
});

test('son siparişi sepete çevirir (tekli sipariş)', () => {
  const r = cartFromOrder({ productId: 'p1', color: 'Siyah', unit: 'çift', totalQuantity: 60, sizeDistribution: { '38': 20, '39': 20, '40': '20', '41': 0 } }, products);
  assert.equal(r.skipped, 0);
  assert.equal(r.items.length, 1);
  assert.equal(r.items[0].totalQuantity, 60);
  assert.deepEqual(r.items[0].sizeDistribution, { '38': 20, '39': 20, '40': 20 });
  assert.equal(r.items[0].color, 'Siyah');
  assert.ok(r.items[0].key);
});

test('kalemli sipariş: katalogda olmayan ürün ve farklı birim atlanır', () => {
  const r = cartFromOrder({
    totalQuantity: 0,
    orderItems: [
      { productId: 'p1', color: 'Beyaz', unit: 'çift', sizeDistribution: { '40': 10 } },
      { productId: 'yok', color: 'Siyah', sizeDistribution: { '40': 10 } },
      { productId: 'm1', unit: 'kg', quantity: 12.5 },
    ],
  }, products);
  assert.equal(r.items.length, 1);
  assert.equal(r.skipped, 2);
  assert.match(lastOrderText({ productId: 'p1', color: 'Siyah', unit: 'çift', totalQuantity: 60, sizeDistribution: { '38': 20, '41': 40 } }, products), /TB-1 Siyah 38–41 · 60 çift/);
});

test('hammadde siparişi kg ve shore ile gelir', () => {
  const r = cartFromOrder({ orderItems: [{ productId: 'm1', unit: 'kg', quantity: 12.5, shoreLevel: 'Standart', shoreValue: 65 }] }, products);
  assert.equal(r.items.length, 1);
  assert.equal(r.items[0].totalQuantity, 12.5);
  assert.equal(r.items[0].unit, 'kg');
});

test('taslak: yaz / oku, boş ve eski taslak atılır', () => {
  const items = cartFromOrder({ productId: 'p1', color: 'Siyah', unit: 'çift', totalQuantity: 20, sizeDistribution: { '40': 20 } }, products).items;
  const raw = serializeDraft({ items, date: '2026-12-20', notes: 'acil' }, 1000);
  const d = parseDraft(raw, 2000);
  assert.equal(d?.items.length, 1);
  assert.equal(d?.date, '2026-12-20');
  assert.equal(d?.notes, 'acil');
  assert.equal(serializeDraft({ items: [], date: '', notes: '' }), null);
  assert.equal(parseDraft(raw, 1000 + DRAFT_MAX_AGE + 1), null);
  assert.equal(parseDraft('bozuk{'), null);
  assert.equal(parseDraft(JSON.stringify({ items: [{ productId: 'p1', totalQuantity: 0 }], at: 1 }), 2), null);
});
