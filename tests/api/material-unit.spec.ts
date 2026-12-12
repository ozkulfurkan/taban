import { test, expect, APIRequestContext } from '@playwright/test';
import { prisma, RUN, createCompany, cleanup } from '../security/helpers';

// Hammadde birimi: kartta seçilir (varsayılan kg), alış kalemine kopyalanır, geçersiz birim reddedilir.

let A: { companyId: string; owner: APIRequestContext };

test.beforeAll(async () => { A = await createCompany('birim'); });
test.afterAll(async () => { await cleanup(); });

const uniq = (p: string) => `${p} ${RUN} ${Math.random().toString(36).slice(2, 7)}`;

test('birim verilmezse kg; metre ile oluşturulan hammadde alışta metre olarak kaydedilir', async () => {
  const kg = await (await A.owner.post('/api/materials', { data: { name: uniq('Granül'), pricePerKg: 2, currency: 'USD' } })).json();
  expect(kg.unit).toBe('kg');

  const r = await A.owner.post('/api/materials', { data: { name: uniq('Kumaş'), unit: 'metre', pricePerKg: 3, currency: 'USD' } });
  expect(r.status(), await r.text()).toBe(201);
  const m = await r.json();
  expect(m.unit).toBe('metre');

  const s = (await (await A.owner.post('/api/suppliers', { data: { name: uniq('Tedarikçi'), currency: 'USD' } })).json()).id;
  const p = await A.owner.post('/api/purchases', { data: { supplierId: s, items: [{ materialId: m.id, qty: 25, unitPrice: 3 }, { materialId: kg.id, qty: 10, unitPrice: 2 }] } });
  expect(p.status(), await p.text()).toBe(201);
  const purchase = await p.json();
  expect(purchase.total).toBe(95);

  const lines = await prisma.purchaseMaterial.findMany({ where: { purchaseId: purchase.id } });
  expect(lines.map(l => [l.materialId, l.unit]).sort()).toEqual([[kg.id, 'kg'], [m.id, 'metre']].sort());
  expect((await prisma.material.findUnique({ where: { id: m.id } }))!.stock).toBe(25);

  const detail = await (await A.owner.get(`/api/purchases/${purchase.id}`)).json();
  expect(detail.purchaseMaterials.find((x: any) => x.materialId === m.id).material.unit).toBe('metre');
});

test('birim düzenlenebilir; listede olmayan birim 400', async () => {
  const m = await (await A.owner.post('/api/materials', { data: { name: uniq('Boya'), pricePerKg: 1, currency: 'TRY' } })).json();
  const ok = await A.owner.put(`/api/materials/${m.id}`, { data: { unit: 'lt' } });
  expect(ok.status(), await ok.text()).toBe(200);
  expect((await ok.json()).unit).toBe('lt');

  expect((await A.owner.put(`/api/materials/${m.id}`, { data: { unit: 'varil' } })).status()).toBe(400);
  expect((await A.owner.post('/api/materials', { data: { name: uniq('X'), unit: 'mil', pricePerKg: 1 } })).status()).toBe(400);
});
