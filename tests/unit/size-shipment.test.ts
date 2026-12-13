// G-21: numara bazında kısmi sevkiyat ve kalan. Çalıştırma: npm run test:unit
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildShipped, remainingLines, remainingSizes, shipLines, shippedSizesSoFar, shippedSoFar, sizesText } from '../../lib/shipment';

const order = { unit: 'çift', totalQuantity: 250, productCode: 'T1', sizeDistribution: { '36': 50, '37': 50, '38': 50, '39': 50, '40': 50 } };

test('çift siparişte kalem numara dağılımını taşır; kg siparişte taşımaz', () => {
  assert.deepEqual(shipLines(order)[0].sizes, { '36': 50, '37': 50, '38': 50, '39': 50, '40': 50 });
  assert.equal(shipLines({ unit: 'kg', totalQuantity: 10, sizeDistribution: { '36': 5 } })[0].sizes, undefined);
  const pkg = { unit: 'çift', totalQuantity: 30, orderItems: [{ productCode: 'A', totalQuantity: 10, sizeDistribution: { '40': 10 } }, { productCode: 'B', totalQuantity: 20, sizeDistribution: { '41': 20 } }] };
  assert.deepEqual(shipLines(pkg).map(l => l.sizes), [{ '40': 10 }, { '41': 20 }]);
});

test('25\'er çift sevk: toplam ve numara başına kalan', () => {
  const lines = shipLines(order);
  const b = buildShipped(lines, { 0: { sizes: { '36': 25, '37': 25, '38': '25', '39': 25, '40': 25 } } });
  assert.ok(!('error' in b));
  if ('error' in b) return;
  assert.equal(b.total, 125);
  assert.deepEqual(b.items[0].sentSizes, { '36': 25, '37': 25, '38': 25, '39': 25, '40': 25 });
  const shipments = [{ items: b.items }];
  assert.equal(remainingLines(lines, shippedSoFar(shipments))[0].remaining, 125);
  assert.deepEqual(remainingSizes(lines[0], shippedSizesSoFar(shipments)), { '36': 25, '37': 25, '38': 25, '39': 25, '40': 25 });
});

test('bazı numaralar önden: gönderilmeyen numaranın kalanı aynen kalır', () => {
  const lines = shipLines(order);
  const b = buildShipped(lines, { 0: { sizes: { '36': 50, '37': 50, '38': 0 } } });
  if ('error' in b) throw new Error(b.error);
  assert.equal(b.total, 100);
  const rs = remainingSizes(lines[0], shippedSizesSoFar([{ items: b.items }]))!;
  assert.deepEqual(rs, { '36': 0, '37': 0, '38': 50, '39': 50, '40': 50 });
  assert.equal(sizesText(rs), '38×50 39×50 40×50');
});

test('doğrulama: kesirli / negatif çift ve siparişte olmayan numara reddedilir', () => {
  const lines = shipLines(order);
  assert.ok('error' in buildShipped(lines, { 0: { sizes: { '36': 2.5 } } }));
  assert.ok('error' in buildShipped(lines, { 0: { sizes: { '36': -1 } } }));
  assert.ok('error' in buildShipped(lines, { 0: { sizes: { '45': 5 } } }));
});

test('eski numarasız sevkiyat: kalem numara bazında bilinmez, toplam üzerinden izlenir', () => {
  const lines = shipLines(order);
  const legacy = [{ items: [{ index: 0, shipped: 100 }] }];
  assert.equal(remainingSizes(lines[0], shippedSizesSoFar(legacy)), null);
  assert.equal(remainingLines(lines, shippedSoFar(legacy))[0].remaining, 150);
  // Sevk edilmeyen (0) kalem numara bilgisini bozmaz
  assert.deepEqual(remainingSizes(lines[0], shippedSizesSoFar([{ items: [{ index: 0, shipped: 0 }] }])), order.sizeDistribution);
});
