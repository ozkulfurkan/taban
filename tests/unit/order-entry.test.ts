// G-27 PR-2: yeni sipariş formu hesapları ve ürün renkleri. Çalıştırma: npm run test:unit
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildOrderBody, bump, fillRange, lineTotal, linesFromOrder, newLine, productColors } from '../../lib/order-entry';
import { normColors, splitColors } from '../../lib/product-colors';

const sizes = ['36', '37', '38', '39', '40', '41'];
const P = [
  { id: 'p1', code: 'T1', name: 'Taban 1', unit: 'çift', sizes, colors: ['Siyah', 'Beyaz'] },
  { id: 'p2', code: 'T2', name: 'Taban 2', unit: 'çift', sizes },
  { id: 'm1', code: 'H1', name: 'Granül', unit: 'kg' },
];

test('aralık doldurma: iki numara arası (dahil), ters sıra da olur', () => {
  assert.deepEqual(fillRange(sizes, {}, '38', '40', 20), { '38': '20', '39': '20', '40': '20' });
  assert.deepEqual(fillRange(sizes, { '36': '5' }, '41', '40', 3), { '36': '5', '40': '3', '41': '3' });
  assert.deepEqual(fillRange(sizes, {}, '38', '99', 3), {});
  assert.deepEqual(fillRange(sizes, {}, '38', '40', 0), {});
});

test('artı/eksi sıfırın altına inmez', () => {
  assert.deepEqual(bump({}, '38', 1), { '38': '1' });
  assert.deepEqual(bump({ '38': '1' }, '38', -1), { '38': '' });
  assert.deepEqual(bump({}, '38', -1), { '38': '' });
});

test('satır toplamı: boş ve harf 0, kg ondalık', () => {
  assert.equal(lineTotal({ ...newLine('p1'), sizes: { '38': '20', '39': '', '40': 'x' } }, P[0]), 20);
  assert.equal(lineTotal({ ...newLine('m1'), qty: '12,5' }, P[2]), 12.5);
});

test('tek kalem çift: tekli sipariş, renk ve hammadde gider', () => {
  const r = buildOrderBody({ customerId: 'c', products: P, lines: [{ ...newLine('p1'), color: ' Siyah ', sizes: { '38': '20', '39': '0' } }], partVariants: { pa: 'mat', pb: '' } });
  assert.ok('body' in r);
  assert.deepEqual(r.body.sizeDistribution, { '38': 20 });
  assert.equal(r.body.color, 'Siyah');
  assert.equal(r.body.productCode, 'T1');
  assert.deepEqual(r.body.partVariantsData, [{ partId: 'pa', materialId: 'mat' }]);
  assert.equal(r.body.orderItems, undefined);
});

test('çok kalem: kalemli sipariş; boş satır ve farklı birim reddedilir', () => {
  const two = buildOrderBody({ customerId: 'c', products: P, lines: [
    { ...newLine('p1'), color: 'Siyah', sizes: { '38': '10' } },
    { ...newLine('p1'), color: 'Beyaz', sizes: { '39': '5' } },
    newLine(),
  ] });
  assert.ok('body' in two);
  assert.equal(two.body.orderItems.length, 2);
  assert.deepEqual(two.body.orderItems[1], { productId: 'p1', color: 'Beyaz', sizeDistribution: { '39': 5 } });
  const empty = buildOrderBody({ customerId: 'c', products: P, lines: [{ ...newLine('p1'), sizes: { '38': '10' } }, newLine('p2')] });
  assert.ok('error' in empty && /T2/.test(empty.error));
  const mixed = buildOrderBody({ customerId: 'c', products: P, lines: [{ ...newLine('p1'), sizes: { '38': '1' } }, { ...newLine('m1'), qty: '3' }] });
  assert.ok('error' in mixed && /birim/.test(mixed.error));
  assert.ok('error' in buildOrderBody({ customerId: '', products: P, lines: [] }));
});

test('kg tek kalem: miktarla kalemli gider', () => {
  const r = buildOrderBody({ customerId: 'c', products: P, lines: [{ ...newLine('m1'), qty: '1250,5' }] });
  assert.ok('body' in r);
  assert.deepEqual(r.body.orderItems, [{ productId: 'm1', quantity: 1250.5 }]);
});

test('son siparişten satırlar: tekli ve kalemli', () => {
  const a = linesFromOrder({ productId: 'p1', color: 'Siyah', sizeDistribution: { '38': 20, '39': 0 } });
  assert.equal(a.length, 1);
  assert.deepEqual(a[0].sizes, { '38': '20' });
  assert.equal(a[0].color, 'Siyah');
  const b = linesFromOrder({ orderItems: [{ productId: 'p1', color: 'Beyaz', sizeDistribution: { '40': 3 } }, { productId: 'p2', sizeDistribution: { '36': 1 } }] });
  assert.deepEqual(b.map(l => l.productId), ['p1', 'p2']);
  assert.equal(linesFromOrder({ productId: null }).length, 0);
});

test('ürün renkleri: tekrarsız, boşsuz; eski tek renk alanı da okunur', () => {
  assert.deepEqual(normColors([' Siyah ', 'siyah', '', 'Beyaz', 3]), ['Siyah', 'Beyaz']);
  assert.deepEqual(splitColors('Siyah, Beyaz; Taba'), ['Siyah', 'Beyaz', 'Taba']);
  assert.deepEqual(productColors({ id: 'x', name: 'x', renk: 'Siyah, Taba' }), ['Siyah', 'Taba']);
  assert.deepEqual(productColors(P[0]), ['Siyah', 'Beyaz']);
});
