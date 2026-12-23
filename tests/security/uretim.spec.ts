import { test, expect } from '@playwright/test';
import { cleanup, createCompany, prisma } from './helpers';

// Üretim girişi ve fasonda ondalık miktar / seçilen hammadde (Ö-2, Ö-9)
test.afterAll(cleanup);

async function factory(name: string) {
  const c = await createCompany(name);
  await prisma.company.update({ where: { id: c.companyId }, data: { companyType: 'GENERAL_MANUFACTURER' } });
  const kumas = await prisma.material.create({ data: { companyId: c.companyId, name: 'Kumaş', unit: 'metre', stock: 100, pricePerKg: 1 } });
  const keten = await prisma.material.create({ data: { companyId: c.companyId, name: 'Keten', unit: 'metre', stock: 100, pricePerKg: 1 } });
  const product = await prisma.product.create({
    data: { companyId: c.companyId, name: 'Gömlek', unit: 'adet', sized: true, sizes: ['S', 'M'], currency: 'TRY', stock: 0, parts: { create: [{ name: 'Gövde', materialId: kumas.id, gramsPerPiece: 0, wasteRate: 0, quantity: 2 }] } },
    include: { parts: true },
  });
  const customer = await prisma.customer.create({ data: { companyId: c.companyId, name: 'Üretim Müşterisi', currency: 'TRY' } });
  const stock = async () => {
    const [p, m, k] = await Promise.all([prisma.product.findUniqueOrThrow({ where: { id: product.id } }), prisma.material.findUniqueOrThrow({ where: { id: kumas.id } }), prisma.material.findUniqueOrThrow({ where: { id: keten.id } })]);
    return { p: p.stock, m: m.stock, k: k.stock };
  };
  const sell = (quantity: number) => c.owner.post('/api/invoices', { data: { customerId: customer.id, vatRate: 0, items: [{ productId: product.id, description: 'Gömlek', quantity, unitPrice: 100 }] } });
  return { ...c, kumas, keten, product, customer, stock, sell };
}

test('varsayılan: üretim ürün stoğunu artırır, hammadde satışta düşer', async () => {
  const f = await factory('uretim-satis');
  const r = await f.owner.post(`/api/products/${f.product.id}/uretim`, { data: { quantity: 50 } });
  expect(r.status()).toBe(201);
  expect(await f.stock()).toEqual({ p: 50, m: 100, k: 100 });
  expect((await f.sell(10)).ok()).toBeTruthy();
  expect(await f.stock()).toEqual({ p: 40, m: 80, k: 100 });
});

test('üretimde düşüm: hammadde bir kez düşer, geri alınca aynısı geri gelir', async () => {
  const f = await factory('uretim-uretim');
  expect((await f.owner.put('/api/company', { data: { materialDeduction: 'YANLIS' } })).status()).toBe(400);
  expect((await f.owner.put('/api/company', { data: { materialDeduction: 'PRODUCTION' } })).ok()).toBeTruthy();
  const r = await f.owner.post(`/api/products/${f.product.id}/uretim`, { data: { sizes: { S: 4, M: 6 }, notes: 'Sabah' } });
  const { id } = await r.json();
  expect(await f.stock()).toEqual({ p: 10, m: 80, k: 100 });

  // Satış, düzenleme ve silme hammaddeye dokunmaz; elle düşüm de reddedilir
  const inv = await (await f.sell(3)).json();
  expect(await f.stock()).toEqual({ p: 7, m: 80, k: 100 });
  expect((await f.owner.post(`/api/invoices/${inv.id}/stok-dusumu`, { data: { adjustments: [{ materialId: f.kumas.id, kgAmount: 6 }] } })).status()).toBe(400);
  expect((await (await f.owner.get(`/api/invoices/${inv.id}`)).json()).materialsAtProduction).toBe(true);
  expect((await f.owner.delete(`/api/invoices/${inv.id}`)).ok()).toBeTruthy();
  expect(await f.stock()).toEqual({ p: 10, m: 80, k: 100 });

  // Koli etiketiyle stoğa ekleme de üretimdir
  expect((await f.owner.post('/api/barcode/stock-entry', { data: { productId: f.product.id, quantity: 5 } })).ok()).toBeTruthy();
  expect(await f.stock()).toEqual({ p: 15, m: 70, k: 100 });

  const led = await (await f.owner.get(`/api/materials/${f.kumas.id}/ekstre`)).json();
  expect(led.entries.filter((e: any) => e.party === 'Üretim').map((e: any) => e.kgAmount).sort()).toEqual([-10, -20]);

  // Reçete sonradan değişse de geri alma düşülen miktarı ekler; ikinci geri alma bir şey yapmaz
  await prisma.productPart.updateMany({ where: { productId: f.product.id }, data: { quantity: 9 } });
  const undo = await Promise.all([1, 2].map(() => f.owner.delete(`/api/products/${f.product.id}/uretim/${id}`)));
  expect(undo.map(x => x.status()).sort()).toEqual([200, 404]);
  expect(await f.stock()).toEqual({ p: 5, m: 90, k: 100 });
});

test('geçersiz miktar, hizmet kalemi ve başka firmanın ürünü reddedilir', async () => {
  const f = await factory('uretim-hata');
  const other = await createCompany('uretim-baska');
  const url = `/api/products/${f.product.id}/uretim`;
  for (const quantity of [0, -5, 2.5, 'abc', null]) expect((await f.owner.post(url, { data: { quantity } })).status()).toBe(400);
  expect((await other.owner.post(url, { data: { quantity: 5 } })).status()).toBe(404);
  expect((await other.owner.get(url)).status()).toBe(404);
  const e = await (await f.owner.post(url, { data: { quantity: 5 } })).json();
  expect((await other.owner.delete(`${url}/${e.id}`)).status()).toBe(404);
  await prisma.product.update({ where: { id: f.product.id }, data: { trackStock: false } });
  expect((await f.owner.post(url, { data: { quantity: 5 } })).status()).toBe(400);
  expect((await f.stock()).p).toBe(5);
});

test('fason: ondalık miktar ve seçilen hammadde kaydedilir, teslimde o hammadde zimmetten düşer', async () => {
  const f = await factory('uretim-fason');
  const other = await createCompany('uretim-fason-baska');
  const foreign = await prisma.material.create({ data: { companyId: other.companyId, name: 'Yabancı', unit: 'metre', pricePerKg: 1 } });
  await prisma.product.update({ where: { id: f.product.id }, data: { unit: 'metre', sized: false } });
  const sub = await prisma.subcontractor.create({ data: { companyId: f.companyId, name: 'Dikimci' } });
  const part = f.product.parts[0].id;
  const post = (data: any) => f.owner.post('/api/subcontractor-orders', { data: { subcontractorId: sub.id, productId: f.product.id, ...data } });
  expect((await post({ quantity: 5, partMaterials: [{ partId: part, materialId: foreign.id }] })).ok()).toBeFalsy();
  const o = await (await post({ quantity: 12.5, partMaterials: [{ partId: part, materialId: f.keten.id }] })).json();
  expect(o.totalPairs).toBe(12.5);
  const req = await (await f.owner.get(`/api/subcontractor-orders/${o.id}/material-requirements`)).json();
  expect(req).toMatchObject([{ materialId: f.keten.id, materialName: 'Keten', kgRequired: 25 }]);

  await prisma.subcontractorStock.createMany({ data: [f.keten, f.kumas].map(m => ({ subcontractorId: sub.id, materialId: m.id, quantity: 40 })) });
  expect((await f.owner.post(`/api/subcontractor-orders/${o.id}/receive-products`, { data: { receivedPairs: 12.5 } })).ok()).toBeTruthy();
  expect((await f.stock()).p).toBe(12.5);
  const left = await prisma.subcontractorStock.findMany({ where: { subcontractorId: sub.id }, select: { materialId: true, quantity: true } });
  expect(Object.fromEntries(left.map(x => [x.materialId, x.quantity]))).toEqual({ [f.keten.id]: 15, [f.kumas.id]: 40 });
  const led = await (await f.owner.get(`/api/products/${f.product.id}/ekstre`)).json();
  expect(led.entries).toMatchObject([{ party: 'Fasondan geldi', qty: 12.5 }]);

  // Adet gibi birimde ondalık yine reddedilir
  await prisma.product.update({ where: { id: f.product.id }, data: { unit: 'adet' } });
  expect((await post({ quantity: 12.5 })).status()).toBe(400);
});
