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

test('İhracat: Gümrük\'e e-Fatura (IHRACAT); eksik GTİP / teslim bilgisi 422; yurt içi müşteride reddedilir', async () => {
  const c = await prisma.customer.create({ data: { companyId: A.companyId, ...base, name: `Deneme Export ${RUN}`, taxOffice: null, isForeign: true, country: 'Almanya', city: 'Berlin' } });
  const p = await prisma.product.create({ data: { companyId: A.companyId, name: `Export Taban ${RUN}`, code: 'EXP-1', unitPrice: 5, currency: 'EUR', unit: 'çift', stock: 1000 } });
  const s = await A.owner.post('/api/invoices', { data: { customerId: c.id, vatRate: 20, items: [{ productId: p.id, description: 'Kauçuk taban', quantity: 100, unitPrice: 5 }] } });
  expect(s.status(), await s.text()).toBe(200);
  const id = (await s.json()).id as string;
  const exp = { einvoiceScenario: 'IHRACAT', exportDeliveryTerms: 'FOB', exportTransportMode: '3', exportPackageType: 'CT', exportPackageCount: 12 };

  // Önizleme: yurt dışı müşteri ve kalemler
  const pv = await (await A.owner.get(`/api/invoices/${id}/einvoice`)).json();
  expect(pv).toMatchObject({ isForeign: true, kind: 'EARSIV' });
  expect(pv.items).toHaveLength(1);

  // GTİP yok → 422 (satış yine de İhracat olarak kaydedilir: ISTISNA/301, KDV 0)
  const m1 = await A.owner.post(`/api/invoices/${id}/einvoice`, { data: { vatRate: 0, tax: exp } });
  expect(m1.status()).toBe(422);
  expect((await m1.json()).missing.map((m: any) => m.key)).toEqual(['items.gtip']);
  expect(await prisma.invoice.findUniqueOrThrow({ where: { id } })).toMatchObject({
    einvoiceScenario: 'IHRACAT', einvoiceType: 'ISTISNA', exemptionCode: '301', vatRate: 0, vatAmount: 0, total: 500,
    exportDeliveryTerms: 'FOB', exportTransportMode: '3', exportPackageType: 'CT', exportPackageCount: 12,
  });
  expect(await prisma.eDocument.count({ where: { invoiceId: id } })).toBe(0);

  // Geçersiz kod 400
  expect((await A.owner.post(`/api/invoices/${id}/einvoice`, { data: { vatRate: 0, tax: { ...exp, exportDeliveryTerms: 'XYZ' } } })).status()).toBe(400);

  // GTİP girilir (kalemde) → gönderilir
  await prisma.invoiceItem.updateMany({ where: { invoiceId: id }, data: { gtip: '640620100000' } });
  const r = await A.owner.post(`/api/invoices/${id}/einvoice`, { data: { vatRate: 0, tax: { ...exp, exportPackageCount: 3 } } });
  expect(r.status(), await r.text()).toBe(200);
  const d = await r.json();
  expect(d).toMatchObject({ kind: 'EFATURA', profile: 'IHRACAT', status: 'SENT' });
  const xml = await (await A.owner.get(`/api/einvoice/${d.id}/xml`)).text();
  expect(xml).toContain('<cbc:ProfileID>IHRACAT</cbc:ProfileID>');
  expect(xml).toContain('<cbc:ID schemeID="VKN">1460415308</cbc:ID>');
  expect(xml).toContain('<cbc:ID schemeID="PARTYTYPE">EXPORT</cbc:ID>');
  expect(xml).toContain('<cbc:CompanyID>DE 000 000 000</cbc:CompanyID>');
  expect(xml).toContain('<cbc:RequiredCustomsID>640620100000</cbc:RequiredCustomsID>');
  expect(xml).toContain('<cbc:ID schemeID="INCOTERMS">FOB</cbc:ID>');
  expect(xml).toContain('<cbc:Quantity>3</cbc:Quantity>');
  expect(xml).toContain('<cbc:TaxExemptionReasonCode>301</cbc:TaxExemptionReasonCode>');

  // Yurt içi müşteride İhracat reddedilir; satış değişmez
  const tr = await prisma.customer.create({ data: { companyId: A.companyId, name: `TR Müşteri ${RUN}`, currency: 'TRY', taxId: '2222222380', taxOffice: 'X', address: 'Y', city: 'Ankara', district: 'Çankaya' } });
  const s2 = await A.owner.post('/api/invoices', { data: { customerId: tr.id, vatRate: 20, items: [{ description: 'Taban', quantity: 1, unitPrice: 10 }] } });
  const id2 = (await s2.json()).id as string;
  const bad = await A.owner.post(`/api/invoices/${id2}/einvoice`, { data: { vatRate: 0, tax: exp } });
  expect(bad.status()).toBe(422);
  expect(await prisma.invoice.findUniqueOrThrow({ where: { id: id2 } })).toMatchObject({ einvoiceScenario: 'TEMEL', vatRate: 20 });
});
