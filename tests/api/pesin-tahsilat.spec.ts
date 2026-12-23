import { test, expect } from '@playwright/test';
import { prisma, createCompany, cleanup } from '../security/helpers';

// Ö-5: satışla birlikte peşin tahsilat. Satış ve tahsilat birlikte yazılır; hatalı tahsilatta satış da oluşmaz.
test.afterAll(async () => { await cleanup(); });

test('peşin tahsilat: kasa ve müşteri bakiyesi, kısmi tutar, hatalı istek hiçbir şey yazmaz', async () => {
  const a = await createCompany('pesin'), b = await createCompany('pesin-b');
  const api = a.owner;
  const post = async (url: string, data: any) => { const r = await api.post(url, { data }); expect(r.ok(), await r.text()).toBeTruthy(); return r.json(); };
  const c = await post('/api/customers', { name: 'Peşin Müşteri', currency: 'TRY' });
  const kasa = await post('/api/accounts', { name: 'Kasa', type: 'Kasa', currency: 'TRY', balance: 100 });
  const usd = await post('/api/accounts', { name: 'Dolar', type: 'Kasa', currency: 'USD' });
  const foreign = await prisma.account.create({ data: { companyId: b.companyId, name: 'Başka', type: 'Kasa', currency: 'TRY' } });
  const sale = (collection: any, quantity = 2) => ({ customerId: c.id, vatRate: 20, items: [{ description: 'Çay', quantity, unitPrice: 50 }], collection });
  const bal = async () => (await prisma.account.findUniqueOrThrow({ where: { id: kasa.id } })).balance;

  const inv = await post('/api/invoices', sale({ method: 'Nakit', accountId: kasa.id }));
  expect(inv.total).toBe(120);
  expect(await bal()).toBe(220);
  const [p] = await prisma.payment.findMany({ where: { companyId: a.companyId } });
  expect(p).toMatchObject({ type: 'RECEIVED', amount: 120, currency: 'TRY', customerId: c.id, accountId: kasa.id, method: 'Nakit', invoiceId: null });
  const st = await (await api.get(`/api/customers/${c.id}/ekstre`)).json();
  expect(st.balance).toBe(0);

  await post('/api/invoices', sale({ method: 'POS', amount: '40,50' }, 1));
  expect((await prisma.payment.findFirstOrThrow({ where: { companyId: a.companyId, method: 'POS' } })).amount).toBe(40.5);
  expect(await bal()).toBe(220);

  const before = await prisma.invoice.count({ where: { companyId: a.companyId } });
  for (const [col, q] of [[{ method: 'Çek' }, 3], [{ method: 'Nakit', amount: 9999 }, 4], [{ method: 'Nakit', amount: 0 }, 5], [{ method: 'Nakit', amount: 'abc' }, 6],
    [{ method: 'Nakit', accountId: usd.id }, 7], [{ method: 'Nakit', accountId: foreign.id }, 8], ['evet', 9]] as const) {
    expect((await api.post('/api/invoices', { data: sale(col, q) })).status(), JSON.stringify(col)).toBe(400);
  }
  expect(await prisma.invoice.count({ where: { companyId: a.companyId } })).toBe(before);
  // İadede tahsilat yazılmaz
  await post('/api/invoices', { ...sale({ method: 'Nakit', accountId: kasa.id }, 10), isReturn: true });
  expect(await bal()).toBe(220);
});
