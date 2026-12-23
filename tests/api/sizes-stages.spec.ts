// Yeni firma tipleri: isteğe bağlı beden, hizmet kalemi (stok takibi kapalı), firma tipine göre aşama adları.
import { test, expect, type APIRequestContext } from '@playwright/test';
import { RUN, cleanup, createCompany, createPortalCustomer, loggedIn, prisma, PASSWORD } from '../security/helpers';

test.afterAll(async () => { await cleanup(); });

async function company(tag: string, companyType: string) {
  const t = await createCompany(`${tag}-${RUN}`);
  await prisma.company.update({ where: { id: t.companyId }, data: { companyType: companyType as any } });
  const cust = await prisma.customer.create({ data: { companyId: t.companyId, name: `Müşteri ${tag}`, currency: 'TRY' } });
  return { ...t, cust: cust.id };
}
async function send(api: APIRequestContext, method: 'post' | 'put', url: string, data: any) {
  const r = await api[method](url, { data });
  expect(r.ok(), `${url} ${r.status()} ${await r.text()}`).toBeTruthy();
  return r.json();
}
const stock = async (id: string) => (await prisma.product.findUniqueOrThrow({ where: { id } })).stock;

test('genel üretim: bedenli gömlek siparişi, sevk, aşama adları ve portal', async () => {
  const t = await company('beden', 'GENERAL_MANUFACTURER');
  const p = await send(t.owner, 'post', '/api/products', { name: 'Gömlek', code: 'GML', unit: 'adet', unitPrice: 100, currency: 'TRY', stock: 100, sized: true });
  expect([p.sized, p.trackStock, p.unit]).toEqual([true, true, 'adet']);
  await prisma.product.update({ where: { id: p.id }, data: { sizes: ['S', 'M', 'L'], portalVisible: true } });

  // Bedenli üründe yalnız miktar gönderen istek reddedilir
  expect((await t.owner.post('/api/orders', { data: { customerId: t.cust, orderItems: [{ productId: p.id, quantity: 5 }] } })).status()).toBe(400);
  const o = await send(t.owner, 'post', '/api/orders', { customerId: t.cust, orderItems: [{ productId: p.id, color: 'Beyaz', sizeDistribution: { L: 3, S: 2 } }] });
  const d = await (await t.owner.get(`/api/orders/${o.id}`)).json();
  expect(d).toMatchObject({ unit: 'adet', totalQuantity: 5, sellerType: 'GENERAL_MANUFACTURER' });
  expect(d.orderItems[0]).toMatchObject({ color: 'Beyaz', sizeDistribution: { L: 3, S: 2 }, totalQuantity: 5 });
  expect(d.orderItems[0].shoreLevel).toBeUndefined();

  const portal = await loggedIn(await createPortalCustomer(t.cust, `beden-p-${RUN}`), PASSWORD, 'portal-credentials');
  const cat = await portal.get('/api/portal/me/catalog');
  expect(cat.headers()['x-seller-type']).toBe('GENERAL_MANUFACTURER');
  expect((await cat.json())[0]).toMatchObject({ id: p.id, sized: true, shore: false });
  const po = await send(portal, 'post', '/api/portal/me/orders', { productId: p.id, sizeDistribution: { M: 4 } });
  const pd = await (await portal.get(`/api/portal/me/orders/${po.id}`)).json();
  expect(pd).toMatchObject({ unit: 'adet', totalQuantity: 4, sellerType: 'GENERAL_MANUFACTURER' });
  // Katalogda olmayan model firmanın varsayılan birimiyle, miktarla
  const free = await send(portal, 'post', '/api/portal/me/orders', { productCode: 'YENI-1', quantity: 7 });
  expect(await prisma.soleOrder.findUniqueOrThrow({ where: { id: free.id } })).toMatchObject({ unit: 'adet', totalQuantity: 7 });
});

test('ürün kaydı: beden ve stok seçenekleri düzenlemede yazılır, göndermeyen istemci değiştirmez', async () => {
  const t = await company('secenek', 'GENERAL_MANUFACTURER');
  const p = await send(t.owner, 'post', '/api/products', { name: 'Çorap', unit: 'çift', unitPrice: 10, currency: 'TRY', sized: false });
  const full = await (await t.owner.get(`/api/products/${p.id}`)).json();
  await send(t.owner, 'put', `/api/products/${p.id}`, { ...full, sized: true, trackStock: false, sizes: ['S', ' M ', 'S'] });
  const saved = await prisma.product.findUniqueOrThrow({ where: { id: p.id } });
  expect([saved.sized, saved.trackStock, saved.sizes]).toEqual([true, false, ['S', 'M']]);
  const { sized: _s, trackStock: _t, ...old } = full;
  await send(t.owner, 'put', `/api/products/${p.id}`, old);
  const kept = await prisma.product.findUniqueOrThrow({ where: { id: p.id } });
  expect([kept.sized, kept.trackStock]).toEqual([true, false]);
  // Bedensiz çift miktarla sipariş edilir
  await prisma.product.update({ where: { id: p.id }, data: { sized: false } });
  const o = await send(t.owner, 'post', '/api/orders', { customerId: t.cust, orderItems: [{ productId: p.id, quantity: 12, color: 'Gri' }] });
  expect(await prisma.soleOrder.findUniqueOrThrow({ where: { id: o.id } })).toMatchObject({ unit: null, totalQuantity: 12, sizeDistribution: {} });
  expect((await t.owner.post('/api/orders', { data: { customerId: t.cust, orderItems: [{ productId: p.id, quantity: 1.5 }] } })).status()).toBe(400);
});

test('hizmet kalemi: satış, iade, silme ve sevk stok oynatmaz; eksi stok listesine girmez', async () => {
  const t = await company('hizmet', 'TRADE_SERVICE');
  const h = await send(t.owner, 'post', '/api/products', { name: 'Danışmanlık', unit: 'saat', unitPrice: 1000, currency: 'TRY', trackStock: false });
  const m = await send(t.owner, 'post', '/api/products', { name: 'Kumaş', unit: 'metre', unitPrice: 50, currency: 'TRY', stock: 10 });
  const items = [{ productId: h.id, description: 'Danışmanlık', quantity: 2.5, unitPrice: 1000 }, { productId: m.id, description: 'Kumaş', quantity: 12.5, unitPrice: 50 }];
  const inv = await send(t.owner, 'post', '/api/invoices', { customerId: t.cust, currency: 'TRY', vatRate: 0, items });
  expect([await stock(h.id), await stock(m.id)]).toEqual([0, -2.5]);
  await send(t.owner, 'put', `/api/invoices/${inv.id}`, { customerId: t.cust, currency: 'TRY', vatRate: 0, items: [{ ...items[0], quantity: 4 }, items[1]] });
  expect([await stock(h.id), await stock(m.id)]).toEqual([0, -2.5]);
  expect((await t.owner.post(`/api/products/${h.id}/stok`, { data: { delta: 5 } })).status()).toBe(400);
  expect((await t.owner.post('/api/barcode/stock-entry', { data: { productId: h.id, quantity: 5 } })).status()).toBe(400);
  expect((await t.owner.delete(`/api/invoices/${inv.id}`)).ok()).toBeTruthy();
  expect([await stock(h.id), await stock(m.id)]).toEqual([0, 10]);
  const o = await send(t.owner, 'post', '/api/orders', { customerId: t.cust, orderItems: [{ productId: m.id, quantity: 2.5 }] });
  expect((await (await t.owner.get(`/api/orders/${o.id}`)).json()).orderItems[0].shoreLevel).toBeUndefined();
});

test('fason: bedensiz üründe miktar, bedenlide dağılım; birim ürünün birimi', async () => {
  const t = await company('fason', 'GENERAL_MANUFACTURER');
  const sub = await prisma.subcontractor.create({ data: { companyId: t.companyId, name: 'Atölye' } });
  const p = await prisma.product.create({ data: { companyId: t.companyId, name: 'Çanta', unit: 'adet', stock: 0 } });
  const base = { subcontractorId: sub.id, productId: p.id };
  expect((await t.owner.post('/api/subcontractor-orders', { data: { ...base, quantity: 2.5 } })).status()).toBe(400);
  expect((await t.owner.post('/api/subcontractor-orders', { data: { ...base } })).status()).toBe(400);
  const so = await send(t.owner, 'post', '/api/subcontractor-orders', { ...base, quantity: 25 });
  expect(so).toMatchObject({ totalPairs: 25, unit: 'adet', sizeDistribution: {} });
  expect((await (await t.owner.get('/api/subcontractor-orders')).json())[0].unit).toBe('adet');
  await prisma.subcontractorOrder.update({ where: { id: so.id }, data: { status: 'COMPLETED' } });
  expect((await t.owner.post(`/api/subcontractor-orders/${so.id}/receive-products`, { data: { receivedPairs: 25 } })).ok()).toBeTruthy();
  expect(await stock(p.id)).toBe(25);
});

test('numune: metreyle satılan üründe ondalık miktar ve ürünün birimi', async () => {
  const t = await company('numune', 'TRADE_SERVICE');
  const p = await prisma.product.create({ data: { companyId: t.companyId, name: 'Kumaş', unit: 'metre', stock: 10 } });
  const s = await send(t.owner, 'post', '/api/samples', { customerId: t.cust, items: [{ productId: p.id, quantity: '1,5' }] });
  expect(s.items[0]).toMatchObject({ unit: 'metre', quantity: 1.5 });
});

test('taban üreticisi: yeni seçenekler yok sayılır, davranış bugünkü gibi', async () => {
  const t = await company('ayni', 'SOLE_MANUFACTURER');
  const p = await send(t.owner, 'post', '/api/products', { name: 'Taban', unit: 'çift', unitPrice: 5, currency: 'TRY', sized: false, trackStock: false });
  const row = await prisma.product.findUniqueOrThrow({ where: { id: p.id } });
  expect([row.sized, row.trackStock]).toEqual([null, true]);
  const o = await send(t.owner, 'post', '/api/orders', { customerId: t.cust, productId: p.id, color: 'Siyah', sizeDistribution: { 40: 6 } });
  expect(await prisma.soleOrder.findUniqueOrThrow({ where: { id: o.id } })).toMatchObject({ unit: null, totalQuantity: 6, orderItems: null });
  expect((await t.owner.post('/api/subcontractor-orders', { data: { subcontractorId: 'yok', quantity: 5 } })).status()).toBeGreaterThanOrEqual(400);
});
