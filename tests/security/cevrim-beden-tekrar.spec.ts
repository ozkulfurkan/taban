import { test, expect } from '@playwright/test';
import { cleanup, createCompany, prisma } from './helpers';
import { nextDay } from '../../lib/recurring';
import { runDueRecurringSales } from '../../lib/recurring-run';
import { toDateInputValue } from '../../lib/time';

// Birim çevrimi, beden bazında stok, tekrarlayan satış (Ö-6, Ö-7, Ö-8)
test.afterAll(cleanup);

async function shop(name: string) {
  const c = await createCompany(name);
  await prisma.company.update({ where: { id: c.companyId }, data: { companyType: 'TRADE_SERVICE' } });
  const customer = await prisma.customer.create({ data: { companyId: c.companyId, name: `${name} müşteri`, currency: 'TRY' } });
  const supplier = await prisma.supplier.create({ data: { companyId: c.companyId, name: `${name} tedarikçi`, currency: 'TRY' } });
  const product = async (data: any) => prisma.product.create({ data: { companyId: c.companyId, name: 'Ürün', unit: 'adet', currency: 'TRY', stock: 0, ...data } });
  const stock = async (id: string) => (await prisma.product.findUniqueOrThrow({ where: { id } })).stock;
  return { ...c, customer, supplier, product, stock };
}

test('koliyle alınır, adetle satılır; stok ve tutar doğru', async () => {
  const f = await shop('cevrim');
  const created = await f.owner.post('/api/products', { data: { name: 'Bant', unit: 'adet', unitPrice: 15, currency: 'TRY', packUnit: 'koli', packSize: 12 } });
  const p = await created.json();
  expect([p.packUnit, p.packSize]).toEqual(['koli', 12]);
  expect((await f.owner.post('/api/products', { data: { name: 'Hatalı', unit: 'adet', packUnit: 'adet', packSize: 2 } })).status()).toBe(400);
  // Çevrimi göndermeyen istemci (mobil) kayıtlı çevrimi silmez
  expect((await f.owner.put(`/api/products/${p.id}`, { data: { name: 'Bant 48', unit: 'adet' } })).ok()).toBeTruthy();
  expect((await prisma.product.findUniqueOrThrow({ where: { id: p.id } })).packSize).toBe(12);

  // 3 koli × 100: adet fiyatı 8,333…; toplam yine 300
  const buy = await f.owner.post('/api/purchases', { data: { supplierId: f.supplier.id, items: [{ productId: p.id, qty: 36, unitPrice: 100 / 12, entered: { unit: 'koli', qty: 3, price: 100 } }] } });
  expect(buy.ok()).toBeTruthy();
  expect((await buy.json()).total).toBe(300);
  expect(await f.stock(p.id)).toBe(36);
  expect((await f.owner.post('/api/invoices', { data: { customerId: f.customer.id, vatRate: 0, items: [{ productId: p.id, description: 'Bant', quantity: 5, unitPrice: 15 }] } })).ok()).toBeTruthy();
  const inv = await (await f.owner.post('/api/invoices', { data: { customerId: f.customer.id, vatRate: 20, items: [{ productId: p.id, description: 'Bant', quantity: 24, unitPrice: 10, entered: { unit: 'koli', qty: 2, price: 120 } }] } })).json();
  expect(inv.total).toBe(288);
  expect(inv.items[0]).toMatchObject({ quantity: 24, unit: 'adet', entered: { unit: 'koli', qty: 2, price: 120 } });
  expect(await f.stock(p.id)).toBe(7);
  // Tutmayan yazım saklanmaz
  const bad = await (await f.owner.post('/api/invoices', { data: { customerId: f.customer.id, vatRate: 0, items: [{ productId: p.id, description: 'Bant', quantity: 1, unitPrice: 10, entered: { unit: 'koli', qty: 2, price: 1 } }] } })).json();
  expect(bad.items[0].entered).toBeNull();
  expect((await f.owner.get(`/api/invoices/${inv.id}/pdf`)).ok()).toBeTruthy();
  expect((await f.owner.delete(`/api/invoices/${inv.id}`)).ok()).toBeTruthy();
  expect(await f.stock(p.id)).toBe(30);
});

test('beden bazında stok: alış, satış, iade, düzenleme, silme ve sayım', async () => {
  const f = await shop('beden');
  const other = await createCompany('beden-baska');
  const p = await f.product({ sized: true, sizes: ['S', 'M', 'L'], stock: 5 });
  const url = `/api/products/${p.id}/beden-stok`;
  const get = async () => { const d = await (await f.owner.get(url)).json(); return { ...d.sizes, bedensiz: d.unsized, started: d.started }; };
  expect(await get()).toEqual({ bedensiz: 5, started: false });
  await f.owner.post('/api/purchases', { data: { supplierId: f.supplier.id, items: [{ productId: p.id, qty: 10, unitPrice: 1, sizes: { S: 4, M: 6 } }] } });
  expect(await get()).toEqual({ S: 4, M: 6, bedensiz: 5, started: true });
  const sell = (sizes: any, quantity: number, extra = {}) => f.owner.post('/api/invoices', { data: { customerId: f.customer.id, vatRate: 0, items: [{ productId: p.id, description: 'Tişört', quantity, unitPrice: 10, sizes }], ...extra } });
  const inv = await (await sell({ S: 1, M: 2 }, 3)).json();
  expect(await get()).toEqual({ S: 3, M: 4, bedensiz: 5, started: true });
  await sell({ M: 1 }, 1, { isReturn: true });
  expect(await get()).toEqual({ S: 3, M: 5, bedensiz: 5, started: true });
  expect((await f.owner.put(`/api/invoices/${inv.id}`, { data: { customerId: f.customer.id, vatRate: 0, items: [{ productId: p.id, description: 'Tişört', quantity: 2, unitPrice: 10, sizes: { S: 2 } }] } })).ok()).toBeTruthy();
  expect(await get()).toEqual({ S: 2, M: 7, bedensiz: 5, started: true });
  await f.owner.delete(`/api/invoices/${inv.id}`);
  expect(await get()).toEqual({ S: 4, M: 7, bedensiz: 5, started: true });

  // Sayım: iki istek aynı anda gelse de stok bir kez düzelir
  expect((await other.owner.get(url)).status()).toBe(404);
  expect((await other.owner.post(url, { data: { sizes: { S: 1 } } })).status()).toBe(404);
  for (const sizes of [{ S: -1 }, { S: 1.5 }, {}, 'x']) expect((await f.owner.post(url, { data: { sizes } })).status()).toBe(400);
  const both = await Promise.all([1, 2].map(() => f.owner.post(url, { data: { sizes: { S: 3, M: 7, L: 2 } } })));
  expect(both.every(r => r.ok())).toBeTruthy();
  expect(await f.stock(p.id)).toBe(12);
  expect(await get()).toEqual({ S: 3, M: 7, L: 2, bedensiz: 0, started: true });
  expect(await prisma.productStockAdjustment.count({ where: { productId: p.id } })).toBe(1);
});

test('tekrarlayan satış: tek satış, sıradaki gün, atlama, duraklatma, başka firma', async () => {
  const f = await shop('tekrar');
  const other = await createCompany('tekrar-baska');
  const today = toDateInputValue();
  const p = await f.product({ name: 'Bakım', unit: 'ay', trackStock: false });
  const body = { customerId: f.customer.id, name: 'Aylık bakım', everyMonths: 1, nextDate: today, vatRate: 20, items: [{ productId: p.id, description: 'Bakım', quantity: 1, unitPrice: 1000 }] };
  for (const bad of [{ name: '' }, { everyMonths: 5 }, { nextDate: '2020-01-01' }, { items: [] }, { endDate: '2020-01-01' }, { currency: 'USD' }]) expect((await f.owner.post('/api/recurring-sales', { data: { ...body, ...bad } })).status()).toBe(400);
  expect((await other.owner.post('/api/recurring-sales', { data: body })).ok()).toBeFalsy();
  const r = await (await f.owner.post('/api/recurring-sales', { data: body })).json();
  expect((await (await f.owner.get('/api/recurring-sales?due=1')).json()).due).toBe(1);
  expect((await (await other.owner.get('/api/recurring-sales')).json()).items).toEqual([]);

  const url = `/api/recurring-sales/${r.id}`;
  for (const res of [await other.owner.get(url), await other.owner.delete(url), await other.owner.post(`${url}/run`, { data: { date: today } }), await other.owner.patch(url, { data: { active: false } })]) expect(res.status()).toBe(404);
  const runs = await Promise.all([1, 2, 3].map(() => f.owner.post(`${url}/run`, { data: { date: today } })));
  expect(runs.map(x => x.status()).sort()).toEqual([201, 409, 409]);
  const sales = await prisma.invoice.findMany({ where: { companyId: f.companyId } });
  expect(sales.map(s => s.total)).toEqual([1200]);
  expect(toDateInputValue(sales[0].date)).toBe(today);
  const next = nextDay(today, 1, Number(today.slice(8)));
  const now = await (await f.owner.get(url)).json();
  expect([now.nextDate, now.state, now.lastInvoiceId]).toEqual([next, 'waiting', sales[0].id]);

  // Eski ekranda kalan form, kesilen ayı geri açamaz
  expect((await f.owner.put(url, { data: { ...body, loadedDate: today } })).status()).toBe(409);
  expect((await f.owner.patch(url, { data: { skip: today } })).status()).toBe(409);
  expect((await (await f.owner.patch(url, { data: { skip: next } })).json()).nextDate).toBe(nextDay(next, 1, Number(today.slice(8))));

  // Duraklatılıp sürdürülünce geçmiş aylar birikmez
  await f.owner.patch(url, { data: { active: false } });
  await prisma.recurringSale.update({ where: { id: r.id }, data: { nextDate: new Date('2025-01-15T00:00:00+03:00'), dayOfMonth: 15 } });
  expect((await f.owner.post(`${url}/run`, { data: { date: '2025-01-15' } })).status()).toBe(409);
  const resumed = await (await f.owner.patch(url, { data: { active: true } })).json();
  expect(resumed.nextDate >= today && resumed.nextDate.endsWith('-15')).toBeTruthy();
  expect((await f.owner.delete(url)).ok()).toBeTruthy();
  expect(await prisma.invoice.count({ where: { companyId: f.companyId } })).toBe(1);
});

test('tekrarlayan satış: günlük görev otomatik olanı keser, hatayı kayda yazar', async () => {
  const f = await shop('tekrar-gorev');
  const today = toDateInputValue();
  const p = await f.product({ stock: 10 });
  const add = async (name: string, extra: any = {}) => (await (await f.owner.post('/api/recurring-sales', { data: { customerId: f.customer.id, name, everyMonths: 1, nextDate: today, vatRate: 0, autoCreate: true, items: [{ productId: p.id, description: 'Ürün', quantity: 2, unitPrice: 50 }], ...extra } })).json()).id as string;
  const auto = await add('Otomatik');
  await add('Onaylı', { autoCreate: false });
  const broken = await add('Silinmiş ürün');
  await prisma.recurringSale.update({ where: { id: broken }, data: { items: [{ productId: 'yok', description: 'x', quantity: 1, unitPrice: 1 }] } });
  const currency = await add('Döviz');
  await prisma.recurringSale.update({ where: { id: currency }, data: { currency: 'USD' } });

  expect(await runDueRecurringSales(new Date(), [f.companyId])).toEqual({ due: 4, created: 1, waiting: 1, failed: 2 });
  expect(await runDueRecurringSales(new Date(), [f.companyId])).toMatchObject({ created: 0 });
  expect(await prisma.invoice.count({ where: { companyId: f.companyId } })).toBe(1);
  expect(await f.stock(p.id)).toBe(8);
  const rows = Object.fromEntries((await prisma.recurringSale.findMany({ where: { companyId: f.companyId } })).map(r => [r.id, r]));
  expect(rows[auto].lastInvoiceId).toBeTruthy();
  expect(rows[broken].lastError).toContain('silinmiş');
  expect(rows[currency].lastError).toContain('Para birimi');
  expect(toDateInputValue(rows[broken].nextDate)).toBe(today);
});
