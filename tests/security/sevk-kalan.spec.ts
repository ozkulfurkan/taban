import { test, expect, APIRequestContext } from '@playwright/test';
import { prisma, RUN, createCompany, cleanup } from './helpers';

// Gelen sipariş listesi: kalan çift ve kalan için hammadde kg (sevkten sonra azalır)
let A: { companyId: string; owner: APIRequestContext };
let orderId: string;

test.beforeAll(async () => {
  A = await createCompany('kalan-a');
  const custId = (await prisma.customer.create({ data: { companyId: A.companyId, name: `Kalan Müşteri ${RUN}` } })).id;
  const productId = (await prisma.product.create({ data: {
    companyId: A.companyId, name: `Kalan Taban ${RUN}`, code: 'KL', unitPrice: 10, sizes: ['38', '39', '40', '41', '42'],
    // 200 g, %25 fire → çift başına 0,25 kg
    parts: { create: [{ name: 'Taban', gramsPerPiece: 200, wasteRate: 25 }] },
  } })).id;
  orderId = (await prisma.soleOrder.create({ data: {
    companyId: A.companyId, customerId: custId, productId, productCode: 'KL', unit: 'çift', orderNo: `KL-${RUN}`,
    sizeDistribution: { '38': 100, '39': 100, '40': 100, '41': 100, '42': 100 }, totalQuantity: 500, status: 'IN_PRODUCTION',
  } })).id;
});
test.afterAll(cleanup);

const row = async () => ((await (await A.owner.get('/api/orders')).json()) as any[]).find(o => o.id === orderId);

test('kalan çift ve kg: 500 çiftten 50 sevk → 450 çift, 112,5 kg', async () => {
  let o = await row();
  expect([o.remainingQty, o.remainingKg]).toEqual([500, 125]);
  // Liste yanıtı ürün reçetesini taşımaz
  expect(o.product.parts).toBeUndefined();

  const r = await A.owner.put(`/api/orders/${orderId}`, { data: { shipment: {
    shipmentDate: new Date().toISOString(), mode: 'new', final: false,
    items: [{ index: 0, sizes: { '38': 10, '39': 10, '40': 10, '41': 10, '42': 10 } }],
  } } });
  expect(r.status(), await r.text()).toBe(200);
  o = await row();
  expect([o.remainingQty, o.remainingKg]).toEqual([450, 112.5]);
  // Sevkiyat kaydında "ordered" sevkten önceki kalandır; ekran kalan = ordered − shipped (450) gösterir
  const it = o.lastShipment?.items?.[0] ?? o.shipments?.[0]?.items?.[0];
  if (it) expect(it.ordered - it.shipped).toBe(450);
});
