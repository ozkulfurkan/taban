import { test, expect, APIRequestContext } from '@playwright/test';
import bcrypt from 'bcryptjs';
import { prisma, PASSWORD, RUN, createCompany, createUser, loggedIn, cleanup } from './helpers';

// G-21: numara bazında kısmi sevkiyat, kalan ve "Kalanı kapat". Müşteri portalı kalanı görür; başka firma göremez.
let A: { companyId: string; owner: APIRequestContext };
let B: { companyId: string; owner: APIRequestContext };
let viewer: APIRequestContext; let M: APIRequestContext;
let custId: string; let productId: string; let pcId: string;
const SIZES = { '36': 50, '37': 50, '38': 50, '39': 50, '40': 50 };

let n = 0;
// Portal sipariş ucu art arda aynı siparişi mükerrer sayar; siparişler doğrudan açılır (müşteriye bağlı, portalda görünür)
const newOrder = async () => (await prisma.soleOrder.create({ data: {
  companyId: A.companyId, customerId: custId, portalCustomerId: pcId, productId, productCode: 'SZ', unit: 'çift',
  orderNo: `SZ-${++n}-${RUN}`, sizeDistribution: SIZES, totalQuantity: 250, status: 'IN_PRODUCTION',
} })).id;
const ship = (id: string, sizes: Record<string, number>, extra: Record<string, unknown> = {}) =>
  A.owner.put(`/api/orders/${id}`, { data: { shipment: { shipmentDate: new Date().toISOString(), mode: 'new', items: [{ index: 0, sizes }], ...extra } } });
const portalOrder = async (id: string) => (await M.get(`/api/portal/me/orders/${id}`)).json();

test.beforeAll(async () => {
  A = await createCompany('sz-a');
  B = await createCompany('sz-b');
  viewer = await loggedIn(await createUser(A.companyId, 'sz-viewer', 'VIEWER', ['orders']));
  custId = (await prisma.customer.create({ data: { companyId: A.companyId, name: `Müşteri ${RUN}` } })).id;
  productId = (await prisma.product.create({ data: { companyId: A.companyId, name: `Taban ${RUN}`, code: 'SZ', unitPrice: 10, portalVisible: true, sizes: ['36', '37', '38', '39', '40'] } })).id;
  const email = `sec-sz-${RUN}@test.local`;
  pcId = (await prisma.portalCustomer.create({ data: { email, companyId: A.companyId, customerId: custId, emailVerified: true, password: await bcrypt.hash(PASSWORD, 10) } })).id;
  M = await loggedIn(email, PASSWORD, 'portal-credentials');
});
test.afterAll(async () => { await viewer.dispose(); await M.dispose(); await cleanup(); });

test('25\'er çift iki kısmi sevk: numara bazında kalan, ikincisinde sipariş otomatik "Sevk Edildi"', async () => {
  const id = await newOrder();
  const r1 = await ship(id, { '36': 25, '37': 25, '38': 25, '39': 25, '40': 25 }, { final: false });
  expect(r1.status(), await r1.text()).toBe(200);
  let o = await portalOrder(id);
  expect(o.status).not.toBe('SHIPPED');
  expect(o.shipments[0].items[0].sentSizes).toEqual({ '36': 25, '37': 25, '38': 25, '39': 25, '40': 25 });
  expect(o.shipments[0].items[0].shipped).toBe(125);
  // Kısmi sevk geçmişe numaralarla yazılır
  expect(o.statusHistory.map((h: any) => h.note).join('\n')).toContain('36×25');
  // Negatif çift reddedilir (fazla sevke sınır yok: ayrı testte)
  const bad = await ship(id, { '36': -1 });
  expect(bad.status()).toBe(400);
  expect((await bad.json()).error).toContain('36 numara');
  // Siparişte olmayan numara ve kesirli çift reddedilir
  expect((await ship(id, { '45': 1 })).status()).toBe(400);
  expect((await ship(id, { '36': 2.5 })).status()).toBe(400);
  // Kalanların tamamı: "final" verilmez, kalan 0 olunca sipariş kapanır
  const r2 = await A.owner.put(`/api/orders/${id}`, { data: { shipment: { shipmentDate: new Date().toISOString(), mode: 'new', items: [{ index: 0, sizes: { '36': 25, '37': 25, '38': 25, '39': 25, '40': 25 } }] } } });
  expect(r2.status(), await r2.text()).toBe(200);
  o = await portalOrder(id);
  expect(o.status).toBe('SHIPPED');
  expect(o.shipments).toHaveLength(2);
});

test('bazı numaralar önden; "Kalanı kapat" kalan numaraları geçmişe yazar ve siparişi kapatır', async () => {
  const id = await newOrder();
  expect((await ship(id, { '36': 50, '37': 50 }, { final: false })).status()).toBe(200);
  // Yetkisiz kullanıcı, başka firma ve sevkiyatsız durum
  expect((await viewer.post(`/api/orders/${id}/close-remaining`, { data: {} })).status()).toBe(403);
  expect((await B.owner.post(`/api/orders/${id}/close-remaining`, { data: {} })).status()).toBe(404);
  expect((await B.owner.get(`/api/orders/${id}`)).status()).toBe(404);
  const fresh = await newOrder();
  expect((await A.owner.post(`/api/orders/${fresh}/close-remaining`, { data: {} })).status()).toBe(409);

  const r = await A.owner.post(`/api/orders/${id}/close-remaining`, { data: { reason: 'Müşteri vazgeçti' } });
  expect(r.status(), await r.text()).toBe(200);
  const note = (await r.json()).note as string;
  expect(note).toContain('38×50 39×50 40×50');
  expect(note).toContain('Müşteri vazgeçti');
  const o = await portalOrder(id);
  expect(o.status).toBe('SHIPPED');
  expect(o.statusHistory.at(-1).note).toBe(note);
  // İkinci kez kapatılamaz
  expect((await A.owner.post(`/api/orders/${id}/close-remaining`, { data: {} })).status()).toBe(409);
});

test('eski numarasız sevkiyat: toplamla devam eder, numara girişi toplam olarak sayılır', async () => {
  const id = await newOrder();
  const r = await A.owner.put(`/api/orders/${id}`, { data: { shipment: { shipmentDate: new Date().toISOString(), mode: 'new', final: false, items: [{ index: 0, shipped: 100 }] } } });
  expect(r.status(), await r.text()).toBe(200);
  const r2 = await ship(id, { '36': 10 }, { final: false });
  expect(r2.status(), await r2.text()).toBe(200);
  const o = await portalOrder(id);
  const last = o.shipments.at(-1).items[0];
  expect(last.shipped).toBe(10);
  expect(last.sentSizes).toBeUndefined();
});

test('kalan 0 olan numaraya ilave sevk: 36×50 sonra 37×50 + 36×10 (fazla sevk); sevk edilmiş siparişe ek sevk', async () => {
  const id = (await prisma.soleOrder.create({ data: {
    companyId: A.companyId, customerId: custId, portalCustomerId: pcId, productId, productCode: 'SZ', unit: 'çift',
    orderNo: `SZ-X-${RUN}`, sizeDistribution: { '36': 50, '37': 50 }, totalQuantity: 100, status: 'IN_PRODUCTION',
  } })).id;
  expect((await ship(id, { '36': 50 }, { final: false })).status()).toBe(200);
  // 36'nın kalanı 0: yine de 10 çift ilave edilir, 37'nin tamamı gider; final verilmez → kalan bitince otomatik "Sevk Edildi"
  const r = await A.owner.put(`/api/orders/${id}`, { data: { shipment: { shipmentDate: new Date().toISOString(), mode: 'new', items: [{ index: 0, sizes: { '36': 10, '37': 50 } }] } } });
  expect(r.status(), await r.text()).toBe(200);
  let o = await portalOrder(id);
  expect(o.status).toBe('SHIPPED');
  expect(o.shipments[1].items[0]).toMatchObject({ shipped: 60, sentSizes: { '36': 10, '37': 50 } });
  // Sevk fişi ve satış 60 çift üzerinden (sipariş ekranından girilen sevkiyat fiş açar)
  const sh = await prisma.orderShipment.findFirstOrThrow({ where: { orderId: id, totalQuantity: 60 } });
  const d = await prisma.dispatch.findUniqueOrThrow({ where: { id: sh.dispatchId! } });
  expect((d.lines as any[])[0]).toMatchObject({ qty: 60, sizes: { '36': 10, '37': 50 } });
  // Sevk edilmiş siparişe ek sevk de girilebilir; geçmişe "Ek sevk" yazılır
  const r2 = await A.owner.put(`/api/orders/${id}`, { data: { shipment: { shipmentDate: new Date().toISOString(), mode: 'new', final: true, items: [{ index: 0, sizes: { '37': 5 } }] } } });
  expect(r2.status(), await r2.text()).toBe(200);
  o = await portalOrder(id);
  expect(o.shipments).toHaveLength(3);
  expect(o.statusHistory.at(-1).note).toContain('Ek sevk');
});
