import { test, expect } from '@playwright/test';
import { prisma, createCompany, createUser, loggedIn, cleanup } from '../security/helpers';

// G-89: müşteri toplamları Satış raporu ve Aylık kâr ile aynıdır.
test.afterAll(async () => { await cleanup(); });

test('müşteri satış ve kârlılığı: toplamlar, önceki dönem, son alım, yetki', async () => {
  const a = await createCompany('mus'), b = await createCompany('mus-b'), cid = a.companyId;
  await prisma.exchangeRate.deleteMany({ where: { currency: 'USD', date: new Date('2026-05-08') } });
  await prisma.exchangeRate.create({ data: { currency: 'USD', date: new Date('2026-05-08'), rate: 40 } });
  const m = await prisma.material.create({ data: { companyId: cid, name: 'PU', pricePerKg: 100, currency: 'TRY' } });
  const mk = (name: string, o: any = {}) => prisma.product.create({ data: { companyId: cid, name, unit: 'çift', currency: 'TRY', unitPrice: 100, laborCurrency: 'TRY', koliCurrency: 'TRY', ...o } });
  const made = await mk('Üretilen', { laborCostPerPair: 10, parts: { create: [{ name: 'Taban', materialId: m.id, gramsPerPiece: 200, wasteRate: 0 }] } }); // maliyet 30
  const blank = await mk('Maliyetsiz');
  const [ali, veli, can] = await Promise.all(['Ali', 'Veli', 'Can'].map(name => prisma.customer.create({ data: { companyId: cid, name, currency: 'TRY' } })));
  let no = 0;
  const sell = (customerId: string, date: string, items: any[], o: any = {}) => {
    const subtotal = items.reduce((s, i) => s + i.quantity * i.unitPrice, 0);
    return prisma.invoice.create({ data: { companyId: cid, customerId, invoiceNo: `M-${++no}`, date: new Date(date), currency: 'TRY', subtotal, vatRate: 20, vatAmount: subtotal * 0.2, total: subtotal * 1.2, status: 'PENDING', ...o,
      items: { create: items.map(i => ({ description: 'x', unit: 'çift', total: i.quantity * i.unitPrice, ...i })) } } });
  };
  await sell(ali.id, '2026-05-10T09:00:00Z', [{ productId: made.id, quantity: 10, unitPrice: 100 }, { productId: blank.id, quantity: 1, unitPrice: 50 }]);
  await sell(ali.id, '2026-05-12T09:00:00Z', [{ productId: made.id, quantity: 2, unitPrice: 100 }], { isReturn: true });
  await sell(ali.id, '2026-05-13T09:00:00Z', [{ productId: made.id, quantity: 99, unitPrice: 100 }], { status: 'CANCELLED' });
  await sell(veli.id, '2026-05-11T09:00:00Z', [{ productId: made.id, quantity: 5, unitPrice: 2 }], { currency: 'USD' }); // 10 USD × 40 = 400
  await sell(veli.id, '2026-05-31T21:30:00Z', [{ productId: made.id, quantity: 1, unitPrice: 100 }]); // İstanbul'da 1 Haziran
  await sell(ali.id, '2026-04-20T09:00:00Z', [{ productId: made.id, quantity: 20, unitPrice: 100 }]);
  await sell(can.id, '2026-04-21T09:00:00Z', [{ productId: made.id, quantity: 3, unitPrice: 100 }]);

  const q = 'from=2026-05-01&to=2026-05-31', url = `/api/reports/customers?${q}`;
  const r = await (await a.owner.get(url)).json();
  const row = (id: string) => r.rows.find((x: any) => x.id === id);
  expect(row(ali.id)).toMatchObject({ net: 850, prevNet: 2000, change: -57.5, docs: 1, unknown: 50, profit: 560, margin: 70, lastSale: '2026-05-10', share: 68 });
  expect(row(veli.id)).toMatchObject({ net: 400, prevNet: 0, change: null, docs: 1, profit: 250, lastSale: '2026-06-01' });
  expect(row(can.id)).toMatchObject({ net: 0, prevNet: 300, change: -100, docs: 0, prevDocs: 1, profit: null, lastSale: '2026-04-21' });
  expect(r.total).toMatchObject({ net: 1250, prevNet: 2300, profit: 810, unknown: 50, buyers: 2, prevBuyers: 2 });
  // Diğer raporlarla aynı
  const sales = await (await a.owner.get(`/api/reports/sales-purchases?side=sales&${q}`)).json();
  const kar = await (await a.owner.get('/api/reports/profit?month=2026-05')).json();
  expect([sales.summary.total.net, kar.net, kar.gross, kar.unknownSales]).toEqual([1250, 1250, 810, 50]);
  expect(sales.previous?.total?.net ?? r.total.prevNet).toBe(r.total.prevNet);

  const { products } = await (await a.owner.get(`${url}&customerId=${ali.id}`)).json();
  expect(products.map((p: any) => [p.name, p.qty, p.sales, p.cost, p.profit])).toEqual([['Üretilen', 8, 800, 240, 560], ['Maliyetsiz', 1, 50, null, null]]);
  // Başka firma ve izin
  expect((await (await b.owner.get(url)).json()).rows).toEqual([]);
  expect((await (await b.owner.get(`${url}&customerId=${ali.id}`)).json()).products).toEqual([]);
  const viewer = await loggedIn(await createUser(cid, 'mus-iz', 'VIEWER', ['reports'])), other = await loggedIn(await createUser(cid, 'mus-ed', 'EDITOR', ['invoices']));
  expect((await viewer.get(url)).status()).toBe(200);
  expect((await other.get(url)).status()).toBe(403);
  expect((await a.owner.get('/api/reports/customers?from=x&to=2026-99-99')).status()).toBe(200);
  await viewer.dispose(); await other.dispose();
});
