import { test, expect } from '@playwright/test';
import { prisma, createCompany, createUser, loggedIn, cleanup } from '../security/helpers';

// G-87: giderler kasayı doğru değiştirir; aylık kâr = KDV'siz satış − iade − maliyet − gider.
test.afterAll(async () => { await cleanup(); });

test('gider: kasa bakiyesi, düzenleme, eski çıkışa kategori, silme, yetki', async () => {
  const a = await createCompany('gider'), b = await createCompany('gider-b');
  const [kasa, usd] = await Promise.all([
    prisma.account.create({ data: { companyId: a.companyId, name: 'Kasa', balance: 1000 } }),
    prisma.account.create({ data: { companyId: a.companyId, name: 'Dolar', currency: 'USD', balance: 500 } }),
  ]);
  const yabanci = await prisma.account.create({ data: { companyId: b.companyId, name: 'B Kasa', balance: 10 } });
  const bal = async (id: string) => (await prisma.account.findUniqueOrThrow({ where: { id } })).balance;
  const day = '2026-05-10', q = '/api/expenses?from=2026-05-01&to=2026-05-31';
  const ok = { category: 'kira', amount: '250,50', accountId: kasa.id, date: day, notes: 'Mayıs' };

  for (const [bad, status] of [[{ ...ok, category: '' }, 400], [{ ...ok, amount: 0 }, 400], [{ ...ok, accountId: '' }, 400], [{ ...ok, accountId: yabanci.id }, 404], [{ ...ok, date: '2026-02-31' }, 400], [null, 400]] as const) {
    expect((await a.owner.post('/api/expenses', { data: bad })).status(), JSON.stringify(bad)).toBe(status);
  }
  expect(await bal(kasa.id)).toBe(1000);
  // Çift tıklama
  const two = await Promise.all([a.owner.post('/api/expenses', { data: ok }), a.owner.post('/api/expenses', { data: ok })]);
  expect(two.map(r => r.status()).sort()).toEqual([201, 409]);
  const e = await two.find(r => r.ok())!.json();
  expect(e).toMatchObject({ category: 'Kira', amount: 250.5, currency: 'TRY', account: { name: 'Kasa' } });
  expect(await bal(kasa.id)).toBe(749.5);

  // Hesap ve döviz değişince iki kasa da doğru
  const put = await a.owner.put(`/api/expenses/${e.id}`, { data: { ...ok, category: 'Kargo', amount: 100, accountId: usd.id } });
  expect(await put.json()).toMatchObject({ category: 'Kargo', amount: 100, currency: 'USD' });
  expect([await bal(kasa.id), await bal(usd.id)]).toEqual([1000, 400]);

  // Eski "Para Çıkışı": dolar kasasında döviz hesabınki; kategori verilince bakiye değişmez
  const old = await (await a.owner.post('/api/payments', { data: { accountId: usd.id, amount: 40, date: day, method: 'Para Çıkışı', notes: 'yakıt', _type: 'PAID' } })).json();
  expect(old.currency).toBe('USD');
  const tr = await (await a.owner.post('/api/payments', { data: { accountId: usd.id, amount: 5, date: day, method: 'Transfer', _type: 'PAID' } })).json();
  const emp = await prisma.employee.create({ data: { companyId: a.companyId, name: 'Usta', department: 'Üretim', role: 'Usta', hireDate: new Date('2026-01-01') } as any });
  const led = await (await a.owner.post(`/api/personnel/${emp.id}/ledger`, { data: { type: 'Maaş', amount: 300, accountId: kasa.id, date: day } })).json();
  const list = await (await a.owner.get(q)).json();
  expect(list.items.map((i: any) => i.id)).toEqual([e.id]);
  expect(list.uncategorized.map((i: any) => i.id)).toEqual([old.id]); // transfer ve maaş yok
  expect(list.categories).toContain('Kargo');
  expect((await a.owner.put(`/api/expenses/${old.id}`, { data: { ...ok, category: 'Yakıt', amount: 40, accountId: usd.id } })).ok()).toBeTruthy();
  expect([await bal(kasa.id), await bal(usd.id)]).toEqual([700, 355]);
  for (const id of [tr.id, led.paymentId]) expect((await a.owner.put(`/api/expenses/${id}`, { data: ok })).status()).toBe(409);
  expect((await (await a.owner.get(q)).json()).totals).toEqual([{ currency: 'USD', amount: 140, categories: [{ category: 'Kargo', amount: 100 }, { category: 'Yakıt', amount: 40 }] }]);

  // Başka firma, roller
  expect((await b.owner.put(`/api/expenses/${e.id}`, { data: { ...ok, accountId: yabanci.id } })).status()).toBe(404);
  const viewer = await loggedIn(await createUser(a.companyId, 'gider-iz', 'VIEWER', ['accounts'])), other = await loggedIn(await createUser(a.companyId, 'gider-ed', 'EDITOR', ['invoices']));
  expect((await viewer.get(q)).status()).toBe(200);
  expect((await viewer.post('/api/expenses', { data: ok })).status()).toBe(403);
  expect((await other.get(q)).status()).toBe(403);
  expect((await other.get('/api/reports/profit')).status()).toBe(403);
  await viewer.dispose(); await other.dispose();

  // Silinince tutar kasaya döner; cari bakiyesi hiç etkilenmez
  expect((await a.owner.delete(`/api/payments/${e.id}`)).ok()).toBeTruthy();
  expect(await bal(usd.id)).toBe(455);
});

test('aylık kâr: iade, döviz, maliyeti bilinmeyen satış, ay sınırı ve maaş yetkisi', async () => {
  const a = await createCompany('kar'), cid = a.companyId;
  // Kur 2026-05 için bilinen değer
  await prisma.exchangeRate.deleteMany({ where: { currency: 'USD', date: new Date('2026-05-08') } });
  await prisma.exchangeRate.create({ data: { currency: 'USD', date: new Date('2026-05-08'), rate: 40 } });
  const m = await prisma.material.create({ data: { companyId: cid, name: 'PU', pricePerKg: 100, currency: 'TRY' } });
  const mk = (name: string, o: any = {}) => prisma.product.create({ data: { companyId: cid, name, unit: 'çift', currency: 'TRY', unitPrice: 100, laborCurrency: 'TRY', koliCurrency: 'TRY', ...o } });
  const made = await mk('Üretilen', { laborCostPerPair: 10, parts: { create: [{ name: 'Taban', materialId: m.id, gramsPerPiece: 200, wasteRate: 0 }] } }); // 20 + 10 = 30
  const bought = await mk('Alınan'), blank = await mk('Maliyetsiz');
  const sup = await prisma.supplier.create({ data: { companyId: cid, name: 'T', currency: 'TRY' } });
  const buy = (price: number, date: string) => prisma.purchase.create({ data: { companyId: cid, supplierId: sup.id, currency: 'TRY', date: new Date(date), total: price, purchaseMaterials: { create: [{ productId: bought.id, kgAmount: 1, unit: 'çift', pricePerKg: price }] } } });
  await buy(70, '2026-03-01'); await buy(60, '2026-04-01');
  const cust = await prisma.customer.create({ data: { companyId: cid, name: 'M', currency: 'TRY' } });
  let no = 0;
  const sell = (date: string, currency: string, items: any[], o: any = {}) => {
    const subtotal = items.reduce((s, i) => s + i.quantity * i.unitPrice, 0);
    return prisma.invoice.create({ data: { companyId: cid, customerId: cust.id, invoiceNo: `K-${++no}`, date: new Date(date), currency, subtotal, vatRate: 20, vatAmount: subtotal * 0.2, total: subtotal * 1.2, status: 'PENDING', ...o,
      items: { create: items.map(i => ({ description: 'x', unit: 'çift', total: i.quantity * i.unitPrice, ...i })) } } });
  };
  await sell('2026-05-10T09:00:00Z', 'TRY', [{ productId: made.id, quantity: 10, unitPrice: 100 }, { productId: blank.id, quantity: 1, unitPrice: 50 }]);
  await sell('2026-05-11T09:00:00Z', 'USD', [{ productId: bought.id, quantity: 5, unitPrice: 2 }]); // 10 USD × 40 = 400
  await sell('2026-05-12T09:00:00Z', 'TRY', [{ productId: made.id, quantity: 2, unitPrice: 100 }], { isReturn: true });
  await sell('2026-05-13T09:00:00Z', 'TRY', [{ productId: made.id, quantity: 99, unitPrice: 100 }], { status: 'CANCELLED' });
  await sell('2026-05-31T21:30:00Z', 'TRY', [{ productId: made.id, quantity: 1, unitPrice: 100 }]); // İstanbul'da 1 Haziran
  const usd = await prisma.account.create({ data: { companyId: cid, name: 'Dolar', currency: 'USD', balance: 0 } });
  await a.owner.post('/api/expenses', { data: { category: 'Kira', amount: 2, accountId: usd.id, date: '2026-05-15' } }); // 80 TL
  const emp = await prisma.employee.create({ data: { companyId: cid, name: 'Usta', department: 'Üretim', role: 'Usta', hireDate: new Date('2026-01-01'), currency: 'TRY' } as any });
  for (const [type, amount] of [['Maaş', 100], ['Avans', 20], ['Hakediş', 500]] as const) await a.owner.post(`/api/personnel/${emp.id}/ledger`, { data: { type, amount, date: '2026-05-20' } });

  const r = await (await a.owner.get('/api/reports/profit?month=2026-05')).json();
  expect(r).toMatchObject({
    sales: 1450, returns: 200, net: 1250, unknownSales: 50, knownSales: 1200,
    cost: 540, gross: 660, // 8×30 + 5×60
    expenses: { total: 80, categories: [{ category: 'Kira', amount: 80 }] }, personnel: 120, rateFallback: false,
  });
  expect(r.products.map((p: any) => [p.name, p.qty, p.sales, p.cost, p.source, p.profit])).toEqual([
    ['Üretilen', 8, 800, 240, 'recipe', 560], ['Alınan', 5, 400, 300, 'purchase', 100], ['Maliyetsiz', 1, 50, null, null, null]]);
  // Satış raporuyla aynı net
  const s = await (await a.owner.get('/api/reports/sales-purchases?side=sales&from=2026-05-01&to=2026-05-31')).json();
  expect(s.summary.total.net).toBe(r.net);
  expect((await (await a.owner.get('/api/reports/profit?month=2026-06')).json()).sales).toBe(100);
  // Personel izni olmayan maaş toplamını göremez
  const rep = await loggedIn(await createUser(cid, 'kar-rapor', 'VIEWER', ['reports']));
  expect((await (await rep.get('/api/reports/profit?month=2026-05')).json()).personnel).toBeNull();
  await rep.dispose();
});
