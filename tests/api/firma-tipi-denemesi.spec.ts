// G-79b: beş firma tipiyle baştan sona denemede bulunan hatalar.
import { test, expect } from '@playwright/test';
import { RUN, cleanup, createCompany, newClient, prisma } from '../security/helpers';

test.afterAll(async () => { await cleanup(); });

const body = (customerId: string, productId: string, quantity: number, extra = {}) => ({ customerId, currency: 'TRY', vatRate: 0, items: [{ productId, description: 'Gömlek', quantity, unitPrice: 10 }], ...extra });

test('müşteri iadesi: hammadde bir daha düşülemez, hammadde ekstresi stokla aynı sonucu verir', async () => {
  const t = await createCompany(`deneme-${RUN}`);
  await prisma.company.update({ where: { id: t.companyId }, data: { companyType: 'GENERAL_MANUFACTURER' } });
  const m = await prisma.material.create({ data: { companyId: t.companyId, name: 'Kumaş', unit: 'metre', stock: 0, pricePerKg: 100, currency: 'TRY' } });
  const cust = await prisma.customer.create({ data: { companyId: t.companyId, name: 'Mağaza', currency: 'TRY' } });
  const sup = await prisma.supplier.create({ data: { companyId: t.companyId, name: 'Kumaşçı', currency: 'TRY' } });
  const pid = (await (await t.owner.post('/api/product-costs', { data: { name: 'Gömlek', currency: 'TRY', unitPrice: 500, laborCostPerPair: 0, extraCosts: [], parts: [{ materialId: m.id, name: 'Beden', gramsPerPiece: 0, wasteRate: 0, quantity: 2 }] } })).json()).id;
  expect((await t.owner.post('/api/purchases', { data: { supplierId: sup.id, currency: 'TRY', items: [{ materialId: m.id, qty: 100, unitPrice: 90 }] } })).ok()).toBeTruthy();
  expect((await t.owner.post('/api/invoices', { data: body(cust.id, pid, 10) })).ok()).toBeTruthy();
  const ret = await (await t.owner.post('/api/invoices', { data: body(cust.id, pid, 3, { isReturn: true }) })).json();

  const again = await t.owner.post(`/api/invoices/${ret.id}/stok-dusumu`, { data: { adjustments: [{ materialId: m.id, kgAmount: 6 }] } });
  expect(again.status()).toBe(400);
  const stock = (await prisma.material.findUniqueOrThrow({ where: { id: m.id } })).stock;
  expect(stock).toBe(80);
  const { entries } = await (await t.owner.get(`/api/materials/${m.id}/ekstre`)).json();
  expect(entries.reduce((s: number, e: any) => s + e.kgAmount, 0)).toBe(stock);
});

test('alışta son alış fiyatı önerilir; iade ve başka firmanın alışı sayılmaz', async () => {
  const a = await createCompany(`fiyat-a-${RUN}`), b = await createCompany(`fiyat-b-${RUN}`);
  const p = await prisma.product.create({ data: { companyId: a.companyId, name: 'Zeytinyağı', unit: 'lt', unitPrice: 250, currency: 'TRY' } });
  const s = await prisma.supplier.create({ data: { companyId: a.companyId, name: 'Üretici', currency: 'TRY' } });
  const buy = (date: string, unitPrice: number, extra = {}) => a.owner.post('/api/purchases', { data: { supplierId: s.id, currency: 'TRY', date, items: [{ productId: p.id, qty: 1, unitPrice }], ...extra } });
  expect(await (await a.owner.get('/api/purchases/last-prices')).json()).toEqual([]);
  for (const [d, n, x] of [['2026-02-01', 180, {}], ['2026-01-01', 150, {}], ['2026-03-01', 99, { isReturn: true }]] as const) expect((await buy(d, n, x)).ok()).toBeTruthy();
  expect(await (await a.owner.get('/api/purchases/last-prices')).json()).toEqual([{ productId: p.id, unitPrice: 180, currency: 'TRY' }]);
  expect(await (await b.owner.get('/api/purchases/last-prices')).json()).toEqual([]);
  expect((await (await newClient()).get('/api/purchases/last-prices')).status()).toBe(401);
});

test('yeni firma 1 USD = 1 TL ile değil, son bilinen kurla açılır', async () => {
  const date = new Date(`${new Date().toISOString().slice(0, 10)}T00:00:00.000Z`);
  const had = await prisma.exchangeRate.findUnique({ where: { currency_date: { currency: 'USD', date } } });
  await prisma.exchangeRate.upsert({ where: { currency_date: { currency: 'USD', date } }, update: {}, create: { currency: 'USD', date, rate: 44.5 } });
  const mail = `kur-${RUN}@example.test`;
  const r = await (await newClient()).post('/api/signup', { data: { name: 'Kur', companyName: `Kur ${RUN}`, email: mail, password: 'Deneme12345', companyType: 'TRADE_SERVICE' }, headers: { 'x-forwarded-for': `10.9.${Date.now() % 250}.7` } });
  expect(r.ok(), await r.text()).toBeTruthy();
  const u = await prisma.user.findUniqueOrThrow({ where: { email: mail }, include: { company: true } });
  expect(u.company!.usdToTry).toBe(had?.rate ?? 44.5);
  if (!had) await prisma.exchangeRate.delete({ where: { currency_date: { currency: 'USD', date } } });
});
