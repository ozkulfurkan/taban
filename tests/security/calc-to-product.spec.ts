import { test, expect } from '@playwright/test';
import { prisma, RUN, createCompany, cleanup } from './helpers';

// B-3: eski hesaplamadan ürün oluşturma; parçalar, işçilik ve boya aktarılır; başka firma erişemez.
test.afterAll(async () => { await cleanup(); });

test('hesaplamadan ürün: reçete, işçilik, boya ve fiyat aktarılır', async () => {
  const A = await createCompany('c2p-a');
  const B = await createCompany('c2p-b');
  const user = await prisma.user.findFirstOrThrow({ where: { companyId: A.companyId } });
  const m = await prisma.material.create({ data: { companyId: A.companyId, name: `TPR ${RUN}`, pricePerKg: 2, currency: 'USD' } });
  const calc = await prisma.soleCalculation.create({ data: {
    companyId: A.companyId, userId: user.id, name: `Bot ${RUN}`, currency: 'USD', laborCostPerPair: 0.8, paintCost: 0.15, sellingPrice: 3.456,
    parts: { create: [{ materialId: m.id, partName: 'Taban', grossWeight: 200, wasteRate: 5, netWeight: 210, cost: 0.42 }] },
  } });
  expect((await B.owner.post(`/api/calculations/${calc.id}/to-product`)).status()).toBe(404);
  const r = await A.owner.post(`/api/calculations/${calc.id}/to-product`);
  expect(r.status(), await r.text()).toBe(201);
  const p = await prisma.product.findUniqueOrThrow({ where: { id: (await r.json()).id }, include: { parts: true, extraCosts: true } });
  expect(p).toMatchObject({ companyId: A.companyId, name: `Bot ${RUN}`, unitPrice: 3.46, currency: 'USD', laborCostPerPair: 0.8 });
  expect(p.parts).toEqual([expect.objectContaining({ materialId: m.id, name: 'Taban', gramsPerPiece: 200, wasteRate: 5 })]);
  expect(p.extraCosts).toEqual([expect.objectContaining({ name: 'Boya', amount: 0.15, currency: 'USD' })]);
});
