// Reçete hesabı uçtan uca: maliyet, satış/düzenleme/silme stoğu, sipariş ihtiyacı, fason ve hammadde ekstresi.
import { test, expect, type APIRequestContext } from '@playwright/test';
import { RUN, createCompany, prisma } from '../security/helpers';

test.describe.configure({ mode: 'serial' });

const near = (n: number) => Math.round(n * 1000) / 1000;
const stockOf = async (id: string) => near((await prisma.material.findUniqueOrThrow({ where: { id } })).stock);

async function sale(api: APIRequestContext, customerId: string, productId: string, quantity: number, extra: Record<string, unknown> = {}) {
  const r = await api.post('/api/invoices', { data: { customerId, currency: 'TRY', vatRate: 0, items: [{ productId, description: 'Ürün', quantity, unitPrice: 10 }], ...extra } });
  expect(r.ok(), await r.text()).toBeTruthy();
  return r.json();
}

test('taban üreticisi: gramlı reçetenin bütün çıktıları (değişmemesi gereken sayılar)', async () => {
  const t = await createCompany(`recete-${RUN}`);
  await prisma.company.update({ where: { id: t.companyId }, data: { usdToTry: 40, eurToTry: 50 } });
  const mk = (name: string, stock: number, pricePerKg: number, currency: string) => prisma.material.create({ data: { companyId: t.companyId, name, stock, pricePerKg, currency } });
  const a = await mk('TERMO', 100, 2, 'USD'), b = await mk('EVA', 50, 80, 'TRY');
  const cust = await prisma.customer.create({ data: { companyId: t.companyId, name: 'Müşteri', currency: 'TRY' } });
  const created = await t.owner.post('/api/product-costs', { data: { name: 'Taban', currency: 'TRY', unitPrice: 60, laborCostPerPair: 3, ciftPerKoli: 20, koliFiyati: 40, extraCosts: [{ name: 'Boya', amount: 1, currency: 'TRY' }],
    parts: [{ materialId: a.id, name: 'Gövde', gramsPerPiece: 200, wasteRate: 5 }, { materialId: b.id, name: 'Dış', gramsPerPiece: 100, wasteRate: 0 }] } });
  expect(created.status()).toBe(201);
  const pid = (await created.json()).id;
  const p = await prisma.product.findUniqueOrThrow({ where: { id: pid } });
  expect(p.unit).toBe('çift');
  // 0,21 kg × 80 TL + 0,1 × 80 + 3 + 2 + 1
  const item = (await (await t.owner.get('/api/product-costs')).json()).items[0];
  expect([near(item.cost), item.margin]).toEqual([30.8, 48.7]);

  const inv = await sale(t.owner, cust.id, pid, 100);
  expect([await stockOf(a.id), await stockOf(b.id)]).toEqual([79, 40]);
  const usage = await (await t.owner.get(`/api/invoices/${inv.id}/stok-dusumu`)).json();
  expect(usage.stockDeducted).toBe(true);
  expect(usage.adjustments.map((x: any) => [x.name, x.kgAmount]).sort()).toEqual([['EVA', 10], ['TERMO', 21]]);
  const ledger = await (await t.owner.get(`/api/materials/${a.id}/ekstre`)).json();
  expect(ledger.entries.map((e: any) => [e.type, e.kgAmount])).toEqual([['satis', -21]]);
  const put = await t.owner.put(`/api/invoices/${inv.id}`, { data: { customerId: cust.id, currency: 'TRY', vatRate: 0, items: [{ productId: pid, description: 'Ürün', quantity: 40, unitPrice: 10 }] } });
  expect(put.ok(), await put.text()).toBeTruthy();
  expect([await stockOf(a.id), await stockOf(b.id)]).toEqual([91.6, 46]);
  expect((await t.owner.delete(`/api/invoices/${inv.id}`)).ok()).toBeTruthy();
  expect([await stockOf(a.id), await stockOf(b.id)]).toEqual([100, 50]);

  const ord = await t.owner.post('/api/orders', { data: { customerId: cust.id, productId: pid, sizeDistribution: { 40: 600 } } });
  expect(ord.ok(), await ord.text()).toBeTruthy();
  await prisma.soleOrder.updateMany({ where: { companyId: t.companyId }, data: { status: 'IN_PRODUCTION' } });
  const need = await (await t.owner.get('/api/orders/uretim')).json();
  expect(need.materialRequirements.map((m: any) => [m.name, m.requiredKg, m.currentStock]).sort()).toEqual([['EVA', 60, 50], ['TERMO', 126, 100]]);
  expect((await (await t.owner.get('/api/orders')).json())[0].remainingKg).toBe(186);

  const sub = await prisma.subcontractor.create({ data: { companyId: t.companyId, name: 'Fasoncu', materialStocks: { create: [{ materialId: a.id, quantity: 30 }] } } });
  const so = await prisma.subcontractorOrder.create({ data: { companyId: t.companyId, orderNo: `F-${RUN}`, subcontractorId: sub.id, productId: pid, sizeDistribution: { 40: 100 }, totalPairs: 100 } });
  const req = await (await t.owner.get(`/api/subcontractor-orders/${so.id}/material-requirements`)).json();
  expect(req.map((r: any) => [r.partName, r.kgRequired, r.deficit])).toEqual([['Gövde', 21, 0], ['Dış', 10, 10]]);
  expect((await t.owner.post(`/api/subcontractor-orders/${so.id}/receive-products`, { data: { receivedPairs: 100 } })).ok()).toBeTruthy();
  expect(near((await prisma.subcontractorStock.findFirstOrThrow({ where: { subcontractorId: sub.id } })).quantity)).toBe(9);
});

test('genel üretim: miktarlı ve gramlı karışık reçete (gömlek: 2 m kumaş, 7 düğme, 15 g iplik)', async () => {
  const t = await createCompany(`gomlek-${RUN}`);
  await prisma.company.update({ where: { id: t.companyId }, data: { companyType: 'GENERAL_MANUFACTURER' } });
  const mk = (name: string, unit: string, stock: number, pricePerKg: number) => prisma.material.create({ data: { companyId: t.companyId, name, unit, stock, pricePerKg, currency: 'TRY' } });
  const kumas = await mk('Keten', 'metre', 100, 100), dugme = await mk('Düğme', 'adet', 1000, 2), iplik = await mk('İplik', 'kg', 5, 400);
  const cust = await prisma.customer.create({ data: { companyId: t.companyId, name: 'Mağaza', currency: 'TRY' } });
  const parts = [{ materialId: kumas.id, name: 'Beden', gramsPerPiece: 0, wasteRate: 10, quantity: 2 }, { materialId: dugme.id, name: 'Düğme', gramsPerPiece: 0, wasteRate: 0, quantity: 7 }, { materialId: iplik.id, name: 'Dikiş', gramsPerPiece: 15, wasteRate: 0, quantity: null }];
  const base = { name: 'Gömlek', currency: 'TRY', unitPrice: 500, laborCostPerPair: 50, extraCosts: [] };
  expect((await t.owner.post('/api/product-costs', { data: { ...base, unit: 'furlong', parts } })).status()).toBe(400);
  expect((await t.owner.post('/api/product-costs', { data: { ...base, parts: [{ ...parts[0], quantity: -1 }] } })).status()).toBe(400);
  const r = await t.owner.post('/api/product-costs', { data: { ...base, parts } });
  expect(r.status(), await r.text()).toBe(201);
  const pid = (await r.json()).id;
  expect((await prisma.product.findUniqueOrThrow({ where: { id: pid } })).unit).toBe('adet');
  // 2,2 m × 100 + 7 × 2 + 0,015 kg × 400 + 50
  expect(near((await (await t.owner.get('/api/product-costs')).json()).items[0].cost)).toBe(290);

  const stocks = async () => [await stockOf(kumas.id), await stockOf(dugme.id), await stockOf(iplik.id)];
  const inv = await sale(t.owner, cust.id, pid, 10);
  expect(await stocks()).toEqual([78, 930, 4.85]);
  const usage = await (await t.owner.get(`/api/invoices/${inv.id}/stok-dusumu`)).json();
  expect(usage.adjustments.map((x: any) => [x.name, x.kgAmount, x.unit]).sort()).toEqual([['Düğme', 70, 'adet'], ['Keten', 22, 'metre'], ['İplik', 0.15, 'kg']].sort());
  expect((await (await t.owner.get(`/api/materials/${kumas.id}/ekstre`)).json()).entries[0].kgAmount).toBe(-22);

  // İade satışı hammadde stoğunu değiştirmez; silinmesi de değiştirmez
  const ret = await sale(t.owner, cust.id, pid, 4, { isReturn: true });
  expect(await stocks()).toEqual([78, 930, 4.85]);
  expect((await t.owner.delete(`/api/invoices/${ret.id}`)).ok()).toBeTruthy();
  expect(await stocks()).toEqual([78, 930, 4.85]);

  // Firma tipi değişse de satışta düşülen hammadde düzenleme ve silmede doğru geri alınır
  await prisma.company.update({ where: { id: t.companyId }, data: { companyType: 'TRADE_SERVICE' } });
  expect((await t.owner.put(`/api/invoices/${inv.id}`, { data: { customerId: cust.id, currency: 'TRY', vatRate: 0, items: [{ productId: pid, description: 'Gömlek', quantity: 5, unitPrice: 10 }] } })).ok()).toBeTruthy();
  expect(await stocks()).toEqual([89, 965, 4.925]);
  expect((await t.owner.delete(`/api/invoices/${inv.id}`)).ok()).toBeTruthy();
  expect(await stocks()).toEqual([100, 1000, 5]);
  // Reçetesiz tipte satış hammadde düşmez, silinince de eklemez
  const trade = await sale(t.owner, cust.id, pid, 3);
  expect(await stocks()).toEqual([100, 1000, 5]);
  await prisma.company.update({ where: { id: t.companyId }, data: { companyType: 'GENERAL_MANUFACTURER' } });
  expect((await t.owner.delete(`/api/invoices/${trade.id}`)).ok()).toBeTruthy();
  expect(await stocks()).toEqual([100, 1000, 5]);

  // Sipariş ihtiyacı ve fason, malzemenin kendi biriminde
  await prisma.soleOrder.create({ data: { companyId: t.companyId, customerId: cust.id, productId: pid, orderNo: `G-${RUN}`, sizeDistribution: { M: 60 }, totalQuantity: 60, status: 'IN_PRODUCTION' } as any });
  const need = await (await t.owner.get('/api/orders/uretim')).json();
  expect(need.materialRequirements.map((m: any) => [m.name, m.requiredKg, m.unit])).toEqual([['Keten', 132, 'metre'], ['Düğme', 420, 'adet'], ['İplik', 0.9, 'kg']]);
  expect((await (await t.owner.get('/api/orders')).json())[0].remainingKg).toBe(0.9);
  const sub = await prisma.subcontractor.create({ data: { companyId: t.companyId, name: 'Atölye', materialStocks: { create: [{ materialId: kumas.id, quantity: 50 }] } } });
  const so = await prisma.subcontractorOrder.create({ data: { companyId: t.companyId, orderNo: `FG-${RUN}`, subcontractorId: sub.id, productId: pid, sizeDistribution: { M: 20 }, totalPairs: 20 } });
  const req = await (await t.owner.get(`/api/subcontractor-orders/${so.id}/material-requirements`)).json();
  expect(req.map((x: any) => [x.partName, x.kgRequired, x.unit])).toEqual([['Beden', 44, 'metre'], ['Düğme', 140, 'adet'], ['Dikiş', 0.3, 'kg']]);
  expect((await t.owner.post(`/api/subcontractor-orders/${so.id}/receive-products`, { data: { receivedPairs: 20 } })).ok()).toBeTruthy();
  expect(near((await prisma.subcontractorStock.findFirstOrThrow({ where: { subcontractorId: sub.id } })).quantity)).toBe(6);

  // Miktarı bilmeyen eski uygulama reçeteyi bozamaz
  const oldParts = parts.map(({ quantity, ...p }) => p);
  const old = await t.owner.put(`/api/product-costs/${pid}`, { data: { ...base, parts: oldParts } });
  expect([old.status(), (await old.json()).error]).toEqual([409, expect.stringContaining('Uygulamayı güncelleyin')]);
  expect((await t.owner.put(`/api/products/${pid}`, { data: { name: 'Gömlek', unitPrice: 1, parts: oldParts } })).status()).toBe(409);
  expect((await prisma.productPart.findMany({ where: { productId: pid }, orderBy: { sortOrder: 'asc' } })).map(p => p.quantity)).toEqual([2, 7, null]);
  // Reçeteye dokunmayan ve yeni uygulamadan gelen istekler geçer
  expect((await t.owner.put(`/api/products/${pid}`, { data: { name: 'Gömlek', unitPrice: 1 } })).ok()).toBeTruthy();
  expect((await t.owner.put(`/api/products/${pid}`, { data: { name: 'Gömlek', unitPrice: 1, parts: parts.map(p => ({ ...p, quantity: p.quantity === null ? null : String(p.quantity) })) } })).ok()).toBeTruthy();
  expect((await prisma.productPart.findMany({ where: { productId: pid }, orderBy: { sortOrder: 'asc' } })).map(p => p.quantity)).toEqual([2, 7, null]);
});
