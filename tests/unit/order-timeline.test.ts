// Sipariş durum çizgisi, sıradaki adım ve "Eksik kapandı" (web + mobil ortak). Çalıştırma: npm run test:unit
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isExternalOrder, isShortClosed, nextStep, timelineInput, timelineStages } from '../../lib/order-timeline';

const order = (extra: Record<string, unknown> = {}) => ({
  status: 'READY_FOR_SHIPMENT', unit: 'çift', totalQuantity: 100, sizeDistribution: { '40': 60, '41': 40 },
  shipments: [] as Array<{ items?: unknown; invoiceId?: string | null }>, ...extra,
});

test('girdi: kısmi sevkte kalan, sevk edilen ve cariye işlenen sayısı', () => {
  const tl = timelineInput(order({ shipments: [{ items: [{ index: 0, shipped: 30, sentSizes: { '40': 30 } }], invoiceId: 'inv1' }] }));
  assert.equal(tl.remaining, 70);
  assert.equal(tl.shipped, 30);
  assert.equal(tl.postedCount, 1);
  assert.equal(tl.shipmentCount, 1);
  assert.equal(tl.external, false);
  const ship = timelineStages(tl).find(s => s.key === 'ship')!;
  assert.equal(ship.state, 'partial');
  assert.match(ship.sub!, /^Kısmi/);
  assert.deepEqual(nextStep(tl), { kind: 'ship', label: 'Sevk et' });
});

test('E-2: firma içi siparişte onay sorulmaz, portal / ağ siparişinde sorulur', () => {
  const own = timelineInput(order({ status: 'ORDER_RECEIVED' }));
  assert.equal(nextStep(own)?.kind, 'status');
  const portal = timelineInput(order({ status: 'ORDER_RECEIVED', portalCustomerId: 'p1' }));
  assert.equal(nextStep(portal)?.kind, 'confirm');
  assert.equal(isExternalOrder({ link: { id: 'l' } }), true);
  assert.equal(isExternalOrder({}), false);
});

test('eksik kapandı: sevk edildi ama kalan var', () => {
  const tl = timelineInput(order({ status: 'SHIPPED', shipments: [{ items: [{ index: 0, shipped: 90 }] }] }));
  assert.equal(tl.remaining, 10);
  assert.equal(isShortClosed('SHIPPED', tl.remaining), true);
  assert.equal(isShortClosed('SHIPPED', 0), false);
  assert.equal(isShortClosed('READY_FOR_SHIPMENT', 10), false);
  assert.equal(timelineStages(tl).find(s => s.key === 'ship')!.label, 'Eksik kapandı');
  assert.equal(nextStep(tl), null);
});

test('Ö-15: kısmi sevkte çizgi "Alındı"da kalmaz, sıradaki adım kalanı sevk etmektir', () => {
  const tl = timelineInput(order({ status: 'ORDER_RECEIVED', shipments: [{ items: [{ index: 0, shipped: 30 }] }] }));
  const st = Object.fromEntries(timelineStages(tl).map(s => [s.key, s]));
  assert.deepEqual([st.received.state, st.prod.state, st.ready.state, st.ship.state, st.ship.label], ['done', 'done', 'done', 'partial', 'Kısmen sevk edildi']);
  assert.deepEqual(nextStep(tl), { kind: 'ship', label: 'Kalanı sevk et' });
  // Üretimdeki siparişte üretim adımı görünmeye devam eder
  const prod = timelineStages(timelineInput(order({ status: 'IN_PRODUCTION', shipments: [{ items: [{ index: 0, shipped: 30 }] }] })));
  assert.equal(prod.find(s => s.key === 'prod')!.state, 'current');
});
