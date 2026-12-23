import { test, expect } from '@playwright/test';
import { prisma, createCompany, createUser, loggedIn, cleanup, newClient } from './helpers';

// Satış belgesi PDF'i: yalnız kendi firması ve satışları görme izni olan kullanıcı açabilir.
test.afterAll(async () => { await cleanup(); });

test('satış belgesi PDF\'i: firma sahibi açar; başka firma, izinsiz kullanıcı ve girişsiz istek açamaz', async () => {
  const a = await createCompany('pdf-a'), b = await createCompany('pdf-b');
  const customer = await prisma.customer.create({ data: { companyId: a.companyId, name: 'Şükrü Öğün', currency: 'TRY' } });
  const inv = await prisma.invoice.create({ data: { companyId: a.companyId, customerId: customer.id, invoiceNo: 'ŞT/1', date: new Date(), currency: 'TRY', subtotal: 10, total: 10, items: { create: [{ description: 'Çay', quantity: 1.5, unit: 'kg', unitPrice: 10, total: 15 }] } } });
  const url = `/api/invoices/${inv.id}/pdf`;
  const r = await a.owner.get(url);
  expect(r.status()).toBe(200);
  expect(r.headers()['content-type']).toBe('application/pdf');
  expect(r.headers()['content-disposition']).toContain('ST_1.pdf');
  expect((await r.body()).subarray(0, 5).toString()).toBe('%PDF-');
  expect((await b.owner.get(url)).status()).toBe(404);
  const usta = await loggedIn(await createUser(a.companyId, 'pdf-usta', 'EDITOR', ['orders-view']));
  expect((await usta.get(url)).status()).not.toBe(200);
  const anon = await newClient();
  expect((await anon.get(url, { maxRedirects: 0 })).status()).not.toBe(200);
  await anon.dispose();
});
