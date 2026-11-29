import { test, expect, APIRequestContext } from '@playwright/test';
import { prisma, RUN, createCompany, createUser, loggedIn, cleanup } from './helpers';

// G-14: iptal edilen siparişi kalıcı silme. Yalnız firma yöneticisi, yalnız iptal edilmiş ve başka kayda bağlı olmayan sipariş.
let A: { companyId: string; owner: APIRequestContext };
let B: { companyId: string; owner: APIRequestContext };
let editor: APIRequestContext;
let custId: string; let productId: string;

const newOrder = async (note: string) => {
  const r = await A.owner.post('/api/orders', { data: { customerId: custId, productId, sizeDistribution: { '40': 5 }, notes: `${note} ${RUN}` } });
  expect(r.status(), await r.text()).toBe(201);
  return (await r.json()) as { id: string; orderNo: string };
};
const cancel = async (id: string) => expect((await A.owner.delete(`/api/orders/${id}`)).status()).toBe(200);

test.beforeAll(async () => {
  A = await createCompany('purge-a');
  B = await createCompany('purge-b');
  editor = await loggedIn(await createUser(A.companyId, 'purge-editor', 'EDITOR', ['orders']));
  custId = (await prisma.customer.create({ data: { companyId: A.companyId, name: `Müşteri ${RUN}` } })).id;
  productId = (await prisma.product.create({ data: { companyId: A.companyId, name: `Taban ${RUN}`, code: 'PG', unitPrice: 10 } })).id;
});
test.afterAll(async () => { await editor.dispose(); await cleanup(); });

test('iptal edilmiş sipariş kalıcı silinir; geçmişi ve mesajları da silinir', async () => {
  const o = await newOrder('kalici');
  // İptal edilmeden kalıcı silinemez
  expect((await A.owner.delete(`/api/orders/${o.id}?permanent=1`)).status()).toBe(409);
  await cancel(o.id);
  // Düzenleyici ve başka firma silemez
  expect((await editor.delete(`/api/orders/${o.id}?permanent=1`)).status()).toBe(403);
  expect((await B.owner.delete(`/api/orders/${o.id}?permanent=1`)).status()).toBe(404);
  const r = await A.owner.delete(`/api/orders/${o.id}?permanent=1`);
  expect(r.status(), await r.text()).toBe(200);
  expect((await A.owner.get(`/api/orders/${o.id}`)).status()).toBe(404);
  expect(await prisma.orderStatusHistory.count({ where: { orderId: o.id } })).toBe(0);
  expect(JSON.stringify(await (await A.owner.get('/api/orders?status=CANCELLED')).json())).not.toContain(o.id);
});

test('satışa işlenmiş sevkiyatı olan iptal sipariş kalıcı silinemez', async () => {
  const o = await newOrder('bagli');
  await prisma.orderShipment.create({ data: { orderId: o.id, shipmentDate: new Date(), invoiceId: `inv-${RUN}` } });
  await prisma.soleOrder.update({ where: { id: o.id }, data: { status: 'CANCELLED' } });
  const r = await A.owner.delete(`/api/orders/${o.id}?permanent=1`);
  expect(r.status()).toBe(409);
  expect((await r.json()).error).toContain('satış');
  expect(await prisma.soleOrder.count({ where: { id: o.id } })).toBe(1);
});

test('İptal edilenleri temizle: bağlı olmayanlar silinir, bağlı olan atlanır ve nedeni döner', async () => {
  const free = await newOrder('toplu-1');
  const free2 = await newOrder('toplu-2');
  const blocked = await newOrder('toplu-bagli');
  const active = await newOrder('aktif');
  for (const o of [free, free2]) await cancel(o.id);
  await prisma.orderShipment.create({ data: { orderId: blocked.id, shipmentDate: new Date(), invoiceId: `inv2-${RUN}` } });
  await prisma.soleOrder.update({ where: { id: blocked.id }, data: { status: 'CANCELLED' } });
  // Yalnız firma yöneticisi
  expect((await editor.post('/api/orders/purge-cancelled')).status()).toBe(403);
  const r = await A.owner.post('/api/orders/purge-cancelled');
  expect(r.status(), await r.text()).toBe(200);
  const d = await r.json();
  expect(d.deleted).toBeGreaterThanOrEqual(2);
  expect(d.skipped.map((x: any) => x.orderNo)).toContain(blocked.orderNo);
  expect(await prisma.soleOrder.count({ where: { id: { in: [free.id, free2.id] } } })).toBe(0);
  expect(await prisma.soleOrder.count({ where: { id: { in: [blocked.id, active.id] } } })).toBe(2);
  // Başka firmanın iptal siparişlerine dokunulmaz
  const other = await prisma.soleOrder.create({ data: { companyId: B.companyId, customerId: (await prisma.customer.create({ data: { companyId: B.companyId, name: `B ${RUN}` } })).id, orderNo: `B-${RUN}`, sizeDistribution: {}, totalQuantity: 1, status: 'CANCELLED' } });
  await A.owner.post('/api/orders/purge-cancelled');
  expect(await prisma.soleOrder.count({ where: { id: other.id } })).toBe(1);
});
