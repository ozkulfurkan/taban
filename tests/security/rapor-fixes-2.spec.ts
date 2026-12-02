import { test, expect } from '@playwright/test';
import { prisma, RUN, PASSWORD, createCompany, newClient, cleanup } from './helpers';

// Test raporu (12/2026) PR-2: alışta KDV (H-7), kâr marjı (H-9), hesap güncellemede 500 (H-10),
// telefon/VKN (H-11), kayıtta uzunluk (H-12).
let A: Awaited<ReturnType<typeof createCompany>>;
test.beforeAll(async () => { A = await createCompany('rf2'); });
test.afterAll(async () => { await cleanup(); });

test('alış: KDV dahil toplam ve oran saklanır; düzenlemede korunur', async () => {
  const sup = await prisma.supplier.create({ data: { companyId: A.companyId, name: `Ted ${RUN}`, currency: 'TRY' } });
  const mat = await prisma.material.create({ data: { companyId: A.companyId, name: `HM ${RUN}`, pricePerKg: 10, currency: 'TRY' } });
  const r = await A.owner.post('/api/purchases', { data: { supplierId: sup.id, currency: 'TRY', vatRate: 20, items: [{ materialId: mat.id, qty: 10, unitPrice: 10 }] } });
  expect(r.status(), await r.text()).toBeLessThan(300);
  const p = await prisma.purchase.findFirstOrThrow({ where: { supplierId: sup.id } });
  expect([p.total, p.vatRate]).toEqual([120, 20]);
  // KDV göndermeyen eski istemci: oran korunur
  const u = await A.owner.put(`/api/purchases/${p.id}`, { data: { items: [{ materialId: mat.id, qty: 5, unitPrice: 10 }] } });
  expect(u.status(), await u.text()).toBeLessThan(300);
  const p2 = await prisma.purchase.findUniqueOrThrow({ where: { id: p.id } });
  expect([p2.total, p2.vatRate]).toEqual([60, 20]);
  // KDV'siz alış (oran yok) eskisi gibi
  await A.owner.post('/api/purchases', { data: { supplierId: sup.id, currency: 'TRY', items: [{ materialId: mat.id, qty: 1, unitPrice: 10 }] } });
  const p3 = await prisma.purchase.findFirstOrThrow({ where: { supplierId: sup.id, total: 10 } });
  expect(p3.vatRate).toBe(0);
});

test('maliyet hesaplama: kâr marjı 0–99 dışı reddedilir', async () => {
  const m = await prisma.material.create({ data: { companyId: A.companyId, name: `M ${RUN}`, pricePerKg: 1, currency: 'USD' } });
  const base = { name: `H ${RUN}`, currency: 'USD', laborMethod: 'direct', laborCurrency: 'USD', parts: [{ materialId: m.id, grossWeight: 100, wasteRate: 0 }] };
  expect((await A.owner.post('/api/calculations', { data: { ...base, profitMargin: 150 } })).status()).toBe(400);
  expect((await A.owner.post('/api/calculations', { data: { ...base, profitMargin: 25 } })).status()).toBeLessThan(300);
});

test('hesap güncelleme: bakiye gönderilmezse 500 yerine bakiyeye dokunulmaz', async () => {
  const acc = await prisma.account.create({ data: { companyId: A.companyId, name: `Kasa ${RUN}`, currency: 'TRY', balance: 75 } });
  const r = await A.owner.put(`/api/accounts/${acc.id}`, { data: { name: `Kasa2 ${RUN}` } });
  expect(r.status()).toBe(200);
  const a = await prisma.account.findUniqueOrThrow({ where: { id: acc.id } });
  expect([a.name, a.balance]).toEqual([`Kasa2 ${RUN}`, 75]);
});

test('müşteri/tedarikçi: geçersiz telefon ve VKN reddedilir', async () => {
  for (const url of ['/api/customers', '/api/suppliers']) {
    expect((await A.owner.post(url, { data: { name: `X ${RUN}`, currency: 'TRY', phone: 'abc-telefon' } })).status()).toBe(400);
    expect((await A.owner.post(url, { data: { name: `X ${RUN}`, currency: 'TRY', taxId: '12' } })).status()).toBe(400);
    const ok = await A.owner.post(url, { data: { name: `Y ${RUN} ${url}`, currency: 'TRY', phone: '+90 532 123 45 67', taxId: '1234567890' } });
    expect(ok.status(), await ok.text()).toBeLessThan(300);
  }
});

test('kayıt: 120 karakterden uzun ad/firma reddedilir', async () => {
  const api = await newClient();
  const r = await api.post('/api/signup', { data: { email: `rf2-${RUN}@example.test`, password: PASSWORD, name: 'Ş'.repeat(121), companyName: 'X' } });
  expect(r.status()).toBe(400);
  await api.dispose();
});
