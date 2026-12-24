import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { PortalOrder } from '../src/core/portal';
import { PORTAL_FILTERS, orderEstimate, portalActions, portalFocus, sourceLabel } from '../src/core/portal-orders';

const o = (x: Partial<PortalOrder>): PortalOrder => ({ id: 'o', orderNo: 'S-1', status: 'ORDER_RECEIVED', createdAt: '', totalQuantity: 10, sizeDistribution: {}, ...x });

test('portal: onaydan önce doğrudan iptal, sonra talep; açık talep varken yenisi yok', () => {
  assert.deepEqual(portalActions(o({})), { canCancel: true, canRequest: false, waiting: null });
  assert.deepEqual(portalActions(o({ confirmedAt: '2026-12-01' })), { canCancel: false, canRequest: true, waiting: null });
  assert.deepEqual(portalActions(o({ status: 'MOLDING', openRequest: 'CANCEL_REQUEST' })), { canCancel: false, canRequest: false, waiting: 'CANCEL_REQUEST' });
  for (const status of ['SHIPPED', 'CANCELLED']) assert.deepEqual(portalActions(o({ status, openRequest: 'CHANGE_REQUEST' })), { canCancel: false, canRequest: false, waiting: null });
});

test('portal süzgeçleri: her durum Tümü dışında tek süzgeçte', () => {
  for (const s of ['ORDER_RECEIVED', 'IN_PRODUCTION', 'MOLDING', 'PAINTING', 'PACKAGING', 'READY_FOR_SHIPMENT', 'SHIPPED', 'CANCELLED']) {
    assert.equal(PORTAL_FILTERS.filter(f => f.key !== 'all' && f.test(s)).length, 1, s);
  }
});

test('ana sayfa: mesaj, 7 gün içindeki termin ve sevke hazır; kapanan siparişin termini sayılmaz', () => {
  const now = Date.parse('2026-12-24T09:00:00Z');
  const list = [
    o({ id: 'a', unreadMessages: 2 }), o({ id: 'b', requestedDeliveryDate: '2026-12-28T00:00:00Z' }),
    o({ id: 'c', status: 'SHIPPED', requestedDeliveryDate: '2026-12-25T00:00:00Z' }), o({ id: 'd', requestedDeliveryDate: '2027-02-01T00:00:00Z' }),
  ];
  assert.deepEqual(portalFocus(list, now).map(f => [f.key, f.list.map(x => x.id)]), [['messages', ['a']], ['due', ['b']]]);
  assert.deepEqual(portalFocus([], now), []);
});

test('tahmini tutar: fiyat gösterilmiyorsa yok; dövizler ayrı, fiyatsız kalem bildirilir', () => {
  assert.equal(orderEstimate(o({ product: { id: 'p', name: '', code: null } })), null);
  const item = (productId: string, totalQuantity: number) => ({ productId, productCode: '', productName: '', color: '', sizeDistribution: {}, totalQuantity });
  assert.deepEqual(orderEstimate(o({ orderItems: [item('p', 10), item('q', 2), item('r', 1)], prices: { p: { unitPrice: 1.5, currency: 'USD' }, q: { unitPrice: 100, currency: 'TRY' } } })),
    { text: '15,00 USD + 200,00 TRY', missing: true });
});

test('kaynak: eski sunucu alanı göndermezse boş', () => {
  assert.equal(sourceLabel({ source: 'firm' }), 'Firma tarafından');
  assert.equal(sourceLabel({}), '');
});
