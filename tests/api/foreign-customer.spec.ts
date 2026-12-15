import { test, expect, APIRequestContext } from '@playwright/test';
import { prisma, RUN, createCompany, cleanup } from '../security/helpers';

// Yurt dışı müşteri: ülke zorunlu, posta kodu serbest; e-belgede alıcı VKN 2222222222, mükellef sorgusu yapılmaz (e-Arşiv),
// ülke XML'e yazılır. Sahte entegratör (EINVOICE_MOCK=1). Tüm firma ve müşteri bilgileri sahtedir.
test.describe.configure({ mode: 'serial' });
let A: { companyId: string; owner: APIRequestContext };

test.beforeAll(async () => {
  A = await createCompany('foreign');
  const s = await A.owner.put('/api/settings/einvoice', { data: { integrator: { password: `p-${RUN}`, corporateCode: 'TSTFIRMA49' } } });
  expect(s.status(), await s.text()).toBe(200);
  await prisma.company.update({
    where: { id: A.companyId },
    data: { taxId: '1111111110', address: 'Deneme Sk. 1', taxOffice: 'Deneme VD', city: 'İstanbul', district: 'Güngören' },
  });
});
test.afterAll(async () => { await cleanup(); });

const base = { name: `Deneme GmbH ${RUN}`, currency: 'EUR', address: 'Musterstr. 1', city: 'Berlin', taxId: 'DE 000 000 000', taxOffice: 'X VD' };

test('yurt dışı müşteri kaydı: ülke zorunlu ve Türkiye olamaz; posta kodu serbest; vergi dairesi tutulmaz', async () => {
  expect((await A.owner.post('/api/customers', { data: { ...base, isForeign: true } })).status()).toBe(400);
  expect((await A.owner.post('/api/customers', { data: { ...base, isForeign: true, country: 'Türkiye' } })).status()).toBe(400);
  expect((await A.owner.post('/api/customers', { data: { ...base, postalCode: '10115-B' } })).status()).toBe(400);

  const r = await A.owner.post('/api/customers', { data: { ...base, isForeign: true, country: 'almanya', postalCode: '10115 B' } });
  expect(r.status(), await r.text()).toBe(200);
  const c = await prisma.customer.findUniqueOrThrow({ where: { id: (await r.json()).id } });
  expect(c).toMatchObject({ isForeign: true, country: 'Almanya', postalCode: '10115 B', taxOffice: null, taxId: 'DE 000 000 000' });
  // Yurt içi müşteride aynı vergi no reddedilir
  expect((await A.owner.post('/api/customers', { data: { ...base, name: `TR ${RUN}`, country: 'Türkiye' } })).status()).toBe(400);

  // Yurt içine çevrilince ülke Türkiye olur
  const u = await A.owner.put(`/api/customers/${c.id}`, { data: { name: c.name, isForeign: false } });
  expect(u.status(), await u.text()).toBe(200);
  expect(await prisma.customer.findUniqueOrThrow({ where: { id: c.id } })).toMatchObject({ isForeign: false, country: 'Türkiye' });
});

test('yurt dışı müşteriye e-belge: e-Arşiv, alıcı 2222222222, ülke XML\'de', async () => {
  const c = await prisma.customer.create({ data: { companyId: A.companyId, ...base, name: `Deneme LLC ${RUN}`, taxOffice: null, isForeign: true, country: 'Irak', city: 'Erbil' } });
  const s = await A.owner.post('/api/invoices', { data: { customerId: c.id, vatRate: 0, items: [{ description: 'Taban', quantity: 10, unitPrice: 5 }] } });
  expect(s.status(), await s.text()).toBe(200);
  const id = (await s.json()).id as string;

  const p = await (await A.owner.get(`/api/invoices/${id}/einvoice`)).json();
  expect(p.kind).toBe('EARSIV');
  expect(p.missing.filter((m: any) => m.key.startsWith('customer.'))).toEqual([]);

  const r = await A.owner.post(`/api/invoices/${id}/einvoice`, { data: { vatRate: 0, tax: { einvoiceScenario: 'TEMEL', einvoiceType: 'ISTISNA', exemptionCode: '301' } } });
  expect(r.status(), await r.text()).toBe(200);
  const d = await r.json();
  expect(d).toMatchObject({ kind: 'EARSIV', status: 'SENT' });
  const xml = await (await A.owner.get(`/api/einvoice/${d.id}/xml`)).text();
  expect(xml).toContain('2222222222');
  expect(xml).toContain('Irak');
  expect(xml).not.toMatch(/ID[^>]*>DE 000 000 000</);
});
