import { test, expect, APIRequestContext } from '@playwright/test';
import { prisma, RUN, createCompany, cleanup } from '../security/helpers';

// 0 tutarlı belgeler (bedelsiz gönderim vb.): alış, satış ve gelen e-faturadan alış kaydedilebilir.

let A: { companyId: string; owner: APIRequestContext };

test.beforeAll(async () => {
  A = await createCompany('sifir');
  const s = await A.owner.put('/api/settings/einvoice', { data: { integrator: { password: `p-${RUN}`, corporateCode: 'TSTFIRMA03' } } });
  expect(s.status(), await s.text()).toBe(200);
});
test.afterAll(async () => { await cleanup(); });

const uniq = (p: string) => `${p} ${RUN} ${Math.random().toString(36).slice(2, 7)}`;

test('alış: 0 fiyatlı kalemle kaydedilir, stok artar, toplam 0', async () => {
  const sup = await (await A.owner.post('/api/suppliers', { data: { name: uniq('Tedarikçi'), currency: 'TRY' } })).json();
  const m = await (await A.owner.post('/api/materials', { data: { name: uniq('Kauçuk'), pricePerKg: 2, currency: 'TRY' } })).json();
  const r = await A.owner.post('/api/purchases', { data: { supplierId: sup.id, vatRate: 20, items: [{ materialId: m.id, qty: 10, unitPrice: 0 }] } });
  expect(r.status(), await r.text()).toBe(201);
  const p = await r.json();
  expect(p.total).toBe(0);
  expect((await prisma.material.findUniqueOrThrow({ where: { id: m.id } })).stock).toBe(10);
  // Kalemsiz 0 tutarlı alış da kaydedilir; negatif toplam reddedilir
  expect((await A.owner.post('/api/purchases', { data: { supplierId: sup.id, total: 0 } })).status()).toBe(201);
  expect((await A.owner.post('/api/purchases', { data: { supplierId: sup.id, total: -5 } })).status()).toBe(400);
});

test('satış: 0 fiyatlı kalemle kaydedilir, toplam 0', async () => {
  const c = await (await A.owner.post('/api/customers', { data: { name: uniq('Müşteri'), currency: 'TRY' } })).json();
  const r = await A.owner.post('/api/invoices', { data: { customerId: c.id, vatRate: 20, items: [{ description: 'Numune taban', quantity: 3, unitPrice: 0 }] } });
  expect(r.status(), await r.text()).toBeLessThan(300);
  const inv = await r.json();
  expect(inv.total).toBe(0);
});

test('gelen e-fatura: 0 tutarlı fatura alışa kaydedilir', async () => {
  const taxId = '3333333352';
  await prisma.supplier.create({ data: { companyId: A.companyId, name: uniq('Bedelsiz Gönderen'), taxId, currency: 'TRY' } });
  const doc = await prisma.incomingDocument.create({ data: {
    companyId: A.companyId, kind: 'EFATURA', uuid: `0f0e0d0c-0000-4000-8000-${RUN.padEnd(12, '0').slice(0, 12)}`, documentNo: `SFR2026${RUN}`.slice(0, 16),
    issueDate: new Date(), senderTaxId: taxId, senderName: 'Bedelsiz Gönderen', currency: 'TRY', payable: 0, taxTotal: 0, profile: 'TEMELFATURA', typeCode: 'SATIS',
  } });
  const r = await A.owner.post(`/api/einvoice/incoming/${doc.id}/link`, { data: {} });
  expect(r.status(), await r.text()).toBe(200);
  const { purchaseId } = await r.json();
  expect((await prisma.purchase.findUniqueOrThrow({ where: { id: purchaseId } })).total).toBe(0);
  expect((await prisma.incomingDocument.findUniqueOrThrow({ where: { id: doc.id } })).status).toBe('LINKED');
});
