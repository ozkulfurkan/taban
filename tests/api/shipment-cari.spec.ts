import { test, expect, APIRequestContext } from '@playwright/test';
import { prisma, RUN, createCompany, createUser, loggedIn, cleanup } from '../security/helpers';

// G-23: her kısmi sevkiyat ayrı satış olarak cariye işlenir. Sipariş ekranından girilen sevkiyat sevk fişi olarak da
// kaydedilir; fiyat eksikse sipariş detayında girilip işlenir. Sevk fişinde numara numara giriş.
let A: { companyId: string; owner: APIRequestContext };
let B: { companyId: string; owner: APIRequestContext };
let editor: APIRequestContext; let viewer: APIRequestContext;
let cust: string; let pPriced: string; let pFree: string;
const SIZES = { '40': 50, '41': 50, '42': 50 };

test.beforeAll(async () => {
  A = await createCompany('scari-a');
  B = await createCompany('scari-b');
  await prisma.company.update({ where: { id: A.companyId }, data: { vatRate: 20 } });
  cust = (await prisma.customer.create({ data: { companyId: A.companyId, name: `Müşteri ${RUN}`, currency: 'TRY' } })).id;
  pPriced = (await prisma.product.create({ data: { companyId: A.companyId, name: `Fiyatlı ${RUN}`, code: 'SC-F', unitPrice: 10, unit: 'çift', stock: 1000 } })).id;
  pFree = (await prisma.product.create({ data: { companyId: A.companyId, name: `Fiyatsız ${RUN}`, code: 'SC-Y', unitPrice: 0, unit: 'çift', stock: 1000 } })).id;
  // Sipariş düzenleyebilen ama fiyat yetkisi olmayan kullanıcı
  editor = await loggedIn(await createUser(A.companyId, 'scari-editor', 'EDITOR', ['orders']));
  viewer = await loggedIn(await createUser(A.companyId, 'scari-viewer', 'VIEWER', ['orders']));
});
test.afterAll(async () => { await editor.dispose(); await viewer.dispose(); await cleanup(); });

let n = 0;
const newOrder = async (productId = pPriced) => (await prisma.soleOrder.create({ data: {
  companyId: A.companyId, customerId: cust, productId, productCode: 'SC', unit: 'çift',
  orderNo: `SC-${++n}-${RUN}`, sizeDistribution: SIZES, totalQuantity: 150, status: 'IN_PRODUCTION',
} })).id;
const ship = (api: APIRequestContext, id: string, sizes: Record<string, number>, post: boolean) =>
  api.put(`/api/orders/${id}`, { data: { shipment: { shipmentDate: new Date().toISOString(), mode: 'new', final: false, post, items: [{ index: 0, sizes }] } } });
const getOrder = async (id: string) => (await A.owner.get(`/api/orders/${id}`)).json();

test('iki kısmi sevkiyat iki ayrı sevk fişi ve iki ayrı satış; müşteriye ikinci bildirim yok', async () => {
  const id = await newOrder();
  const r1 = await ship(A.owner, id, { '40': 25, '41': 25, '42': 0 }, true);
  expect(r1.status(), await r1.text()).toBe(200);
  expect((await r1.json()).dispatch).toMatchObject({ posted: true });
  const r2 = await ship(A.owner, id, { '40': 25, '41': 0, '42': 10 }, true);
  expect(r2.status(), await r2.text()).toBe(200);

  const o = await getOrder(id);
  expect(o.shipments).toHaveLength(2);
  const invIds = o.shipments.map((s: any) => s.invoiceId);
  expect(new Set(invIds).size).toBe(2);
  for (const s of o.shipments) {
    expect(s.dispatch.invoiceNo).toBeTruthy();
    expect(s.dispatch.missing).toEqual([]);
  }
  const invs = await prisma.invoice.findMany({ where: { id: { in: invIds } }, include: { items: true } });
  // 50 çift × 10 TL + %20 KDV = 600; 35 çift → 420
  expect(invs.map(i => i.total).sort((a, b) => a - b)).toEqual([420, 600]);
  // Fiş numaraları sevkiyatlara irsaliye no olarak yazılır; fişte numaralar saklanır
  const ds = await prisma.dispatch.findMany({ where: { id: { in: o.shipments.map((s: any) => s.dispatchId) } } });
  expect(ds).toHaveLength(2);
  expect(ds.map(d => (d.lines as any[])[0].sizes)).toContainEqual({ '40': 25, '41': 25 });
  expect(o.shipments.map((s: any) => s.deliveryNoteNo).sort()).toEqual(ds.map(d => d.no).sort());
  // Kısmi sevk geçmişi her sevkiyat için bir kez
  const partial = await prisma.orderStatusHistory.count({ where: { orderId: id, note: { startsWith: 'Kısmi sevk' } } });
  expect(partial).toBe(2);
  // Fişi olan sevkiyat sipariş ekranından düzenlenemez
  const edit = await A.owner.put(`/api/orders/${id}`, { data: { shipment: { shipmentDate: new Date().toISOString(), shipmentId: o.shipments[0].id, items: [{ index: 0, shipped: 1 }] } } });
  expect(edit.status()).toBe(409);
  expect((await edit.json()).dispatchId).toBe(o.shipments[0].dispatchId);
});

test('"Cari hesaba işle" seçilmezse fiş taslak kalır; sipariş detayından ayrıca işlenir, ikinci kez işlenmez', async () => {
  const id = await newOrder();
  const r = await ship(A.owner, id, { '40': 10 }, false);
  expect(r.status(), await r.text()).toBe(200);
  expect((await r.json()).dispatch).toMatchObject({ posted: false });
  let o = await getOrder(id);
  const sh = o.shipments[0];
  expect(sh.dispatch).toMatchObject({ status: 'DRAFT', invoiceId: null, missing: [] });
  // Yetkisi olmayanlar işleyemez; başka firma göremez
  expect((await viewer.post(`/api/orders/${id}/shipments/${sh.id}/post`, { data: {} })).status()).toBe(403);
  expect((await editor.post(`/api/orders/${id}/shipments/${sh.id}/post`, { data: {} })).status()).toBe(403);
  expect((await B.owner.post(`/api/orders/${id}/shipments/${sh.id}/post`, { data: {} })).status()).toBe(404);
  const p = await A.owner.post(`/api/orders/${id}/shipments/${sh.id}/post`, { data: {} });
  expect(p.status(), await p.text()).toBe(200);
  expect(await p.json()).toMatchObject({ posted: true, dispatchId: sh.dispatchId });
  o = await getOrder(id);
  expect(o.shipments[0].invoiceId).toBeTruthy();
  expect((await A.owner.post(`/api/orders/${id}/shipments/${sh.id}/post`, { data: {} })).status()).toBe(409);
});

test('fiyatı eksik sevkiyat: fiyat bekliyor görünür, sipariş detayında fiyat girilip işlenir', async () => {
  const id = await newOrder(pFree);
  const r = await ship(A.owner, id, { '41': 20 }, true);
  expect(r.status(), await r.text()).toBe(200);
  const di = (await r.json()).dispatch;
  expect(di.posted).toBe(false);
  expect(di.reason).toContain('Fiyat');
  const sh = (await getOrder(id)).shipments[0];
  expect(sh.dispatch.missing).toEqual([expect.objectContaining({ i: 0, qty: 20, unitPrice: null })]);
  // Fiyat verilmeden: taslak kalır, neden döner
  const p0 = await A.owner.post(`/api/orders/${id}/shipments/${sh.id}/post`, { data: {} });
  expect(await p0.json()).toMatchObject({ posted: false });
  // Geçersiz fiyat reddedilir; geçerli fiyatla işlenir
  expect(await (await A.owner.post(`/api/orders/${id}/shipments/${sh.id}/post`, { data: { prices: { 0: -5 } } })).json()).toMatchObject({ posted: false });
  const p = await A.owner.post(`/api/orders/${id}/shipments/${sh.id}/post`, { data: { prices: { 0: 7.5 } } });
  expect(p.status(), await p.text()).toBe(200);
  const j = await p.json();
  expect(j.posted).toBe(true);
  const inv = await prisma.invoice.findUniqueOrThrow({ where: { id: j.invoice.id } });
  expect(inv.total).toBe(180); // 20 × 7,5 × 1,2
});

test('fişi olmayan eski sevkiyat: "Cariye işle" önce fiş açar; satışa çevrilmiş sipariş işlenmez', async () => {
  const id = await newOrder();
  const old = await prisma.orderShipment.create({ data: { orderId: id, shipmentDate: new Date(), items: [{ index: 0, productCode: 'SC', productName: 'x', unit: 'çift', ordered: 150, shipped: 30 }], totalQuantity: 30 } });
  const p = await A.owner.post(`/api/orders/${id}/shipments/${old.id}/post`, { data: {} });
  expect(p.status(), await p.text()).toBe(200);
  const j = await p.json();
  expect(j.posted).toBe(true);
  const after = await prisma.orderShipment.findUniqueOrThrow({ where: { id: old.id } });
  expect(after.dispatchId).toBe(j.dispatchId);
  expect(after.invoiceId).toBe(j.invoice.id);
  // Yeni sevkiyat açılmadı (aynı sevkiyat fişe bağlandı)
  expect(await prisma.orderShipment.count({ where: { orderId: id } })).toBe(1);

  const conv = await newOrder();
  const s2 = await prisma.orderShipment.create({ data: { orderId: conv, shipmentDate: new Date(), items: [{ index: 0, shipped: 5 }], totalQuantity: 5 } });
  const inv = await prisma.invoice.create({ data: { companyId: A.companyId, customerId: cust, invoiceNo: `SC-INV-${RUN}`, date: new Date() } });
  await prisma.soleOrder.update({ where: { id: conv }, data: { invoiceId: inv.id } });
  const c = await A.owner.post(`/api/orders/${conv}/shipments/${s2.id}/post`, { data: {} });
  expect(c.status()).toBe(409);
});

test('sevk fişinde numara numara giriş: sevkiyata numaralar yazılır, doğrulama ve düzenleme', async () => {
  const id = await newOrder();
  const ol = await (await A.owner.get(`/api/dispatches/open-lines?customerId=${cust}`)).json();
  const line = ol.orders.find((o: any) => o.orderId === id).lines[0];
  expect(line.sizes).toEqual(SIZES);
  const send = (sizes: Record<string, unknown>) => A.owner.post('/api/dispatches', { data: { customerId: cust, vatRate: 20, post: false, lines: [{ orderId: id, orderLineIndex: 0, qty: 999, sizes }] } });
  expect((await send({ '40': 2.5 })).status()).toBe(400);
  expect((await send({ '45': 1 })).status()).toBe(400);
  expect((await send({ '40': -3 })).status()).toBe(400);
  const r = await send({ '40': 20, '41': 0, '42': '5' });
  expect(r.status(), await r.text()).toBe(201);
  const d = await r.json();
  // Miktar numaraların toplamıdır (istemcinin qty değeri yok sayılır)
  expect((d.lines as any[])[0]).toMatchObject({ qty: 25, sizes: { '40': 20, '42': 5 } });
  let o = await getOrder(id);
  expect(o.shipments[0].items[0].sentSizes).toEqual({ '40': 20, '42': 5 });
  // Düzenleme numaraları yeniden yazar
  const u = await A.owner.put(`/api/dispatches/${d.id}`, { data: { customerId: cust, vatRate: 20, post: false, lines: [{ orderId: id, orderLineIndex: 0, sizes: { '40': 30, '41': 10 } }] } });
  expect(u.status(), await u.text()).toBe(200);
  o = await getOrder(id);
  expect(o.shipments).toHaveLength(1);
  expect(o.shipments[0].items[0].sentSizes).toEqual({ '40': 30, '41': 10 });
  const ol2 = await (await A.owner.get(`/api/dispatches/open-lines?customerId=${cust}`)).json();
  expect(ol2.orders.find((x: any) => x.orderId === id).lines[0].sizes).toEqual({ '40': 20, '41': 40, '42': 50 });
});

test('ürünü olmayan, yalnız kodlu sipariş kalemi: sevkiyat fiş açar (ad = ürün kodu)', async () => {
  const id = (await prisma.soleOrder.create({ data: {
    companyId: A.companyId, customerId: cust, productCode: 'KODLU', unit: 'çift',
    orderNo: `SC-K-${RUN}`, sizeDistribution: { '40': 5 }, totalQuantity: 5, status: 'IN_PRODUCTION',
  } })).id;
  const r = await ship(A.owner, id, { '40': 5 }, false);
  expect(r.status(), await r.text()).toBe(200);
  const di = (await r.json()).dispatch;
  expect(di.dispatchId, JSON.stringify(di)).toBeTruthy();
  const d = await prisma.dispatch.findUniqueOrThrow({ where: { id: di.dispatchId } });
  expect((d.lines as any[])[0].name).toBe('KODLU');
});

