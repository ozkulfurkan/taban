import { test, expect } from '@playwright/test';
import { prisma, RUN, createCompany, cleanup } from './helpers';

test.afterAll(async () => { await cleanup(); });

test('maliyet kaydı: başka firma erişemez, yalnız maliyet alanları değişir', async () => {
  const A = await createCompany('cost-a');
  const B = await createCompany('cost-b');
  const mk = (companyId: string) => prisma.material.create({ data: { companyId, name: `M ${RUN}`, pricePerKg: 100, currency: 'TRY' } });
  const [ma, mb] = [await mk(A.companyId), await mk(B.companyId)];
  const p = await prisma.product.create({ data: { companyId: A.companyId, name: `P ${RUN}`, stock: 7, colors: ['Siyah'], sizes: ['40'], notes: 'not', code: 'K1' } });
  const body = (materialId: string) => ({ name: `P2 ${RUN}`, currency: 'TRY', unitPrice: 50, laborCostPerPair: 5, laborCurrency: 'TRY', ciftPerKoli: 0, koliFiyati: 0, koliCurrency: 'TRY',
    parts: [{ materialId, name: 'Taban', gramsPerPiece: 100, wasteRate: 0 }], extraCosts: [] });

  expect((await B.owner.put(`/api/product-costs/${p.id}`, { data: body(mb.id) })).status()).toBe(404);
  expect((await A.owner.put(`/api/product-costs/${p.id}`, { data: body(mb.id) })).status()).toBe(404); // başka firmanın hammaddesi
  expect((await A.owner.post('/api/product-costs', { data: body(mb.id) })).status()).toBe(404);
  expect((await A.owner.put(`/api/product-costs/${p.id}`, { data: { ...body(ma.id), unitPrice: -5 } })).status()).toBe(400);
  expect((await A.owner.put(`/api/product-costs/${p.id}`, { data: body(ma.id) })).status()).toBe(200);
  const after = await prisma.product.findUniqueOrThrow({ where: { id: p.id }, include: { parts: true } });
  expect(after).toMatchObject({ name: `P2 ${RUN}`, unitPrice: 50, stock: 7, colors: ['Siyah'], sizes: ['40'], notes: 'not', code: 'K1' });
  expect(after.parts).toHaveLength(1);

  const list = await (await A.owner.get('/api/product-costs')).json();
  expect(list.items).toEqual([expect.objectContaining({ id: p.id, cost: 15, margin: 70 })]);
  expect((await (await B.owner.get('/api/product-costs')).json()).items).toEqual([]);
});
