import { test, expect, APIRequestContext } from '@playwright/test';
import { prisma, createCompany, createUser, loggedIn, cleanup } from '../security/helpers';

// Depolar: toplam stok = Ana Depo + ek depolar. Depo gönderilmezse her şey Ana Depo'da.

type Firm = { companyId: string; owner: APIRequestContext };
let A: Firm, B: Firm;
let c: any, s: any;

async function ok(api: APIRequestContext, url: string, data: any, method: 'post' | 'put' | 'patch' = 'post') {
  const r = await api[method](url, { data });
  expect(r.ok(), `${url} ${r.status()} ${await r.text()}`).toBeTruthy();
  return r.json();
}
const depot = (name: string, f = A) => ok(f.owner, '/api/warehouses', { name });
const product = (name: string, stock = 0) => ok(A.owner, '/api/products', { name, unit: 'çift', unitPrice: 100, currency: 'TRY', stock });
async function material(name: string, stock: number) {
  const m = await ok(A.owner, '/api/materials', { name, unit: 'kg', pricePerKg: 10, currency: 'TRY' });
  await ok(A.owner, `/api/materials/${m.id}/stok`, { type: 'stok_guncelleme', absoluteValue: stock });
  return m;
}
/** { 'Ana Depo': 5, Mağaza: 3, toplam: 8 } */
async function where(kind: 'products' | 'materials', id: string) {
  const x = await (await A.owner.get(`/api/${kind}/${id}`)).json();
  return { toplam: x.stock, ...Object.fromEntries(x.depots.filter((d: any) => d.quantity).map((d: any) => [d.name, d.quantity])) };
}

test.beforeAll(async () => {
  A = await createCompany('depo'); B = await createCompany('depo-b');
  await prisma.company.update({ where: { id: A.companyId }, data: { companyType: 'GENERAL_MANUFACTURER' } });
  c = await ok(A.owner, '/api/customers', { name: 'Müşteri', currency: 'TRY' });
  s = await ok(A.owner, '/api/suppliers', { name: 'Tedarikçi', currency: 'TRY' });
});
test.afterAll(async () => { await cleanup(); });

test('ek depo yokken depo bilgisi gelmez; ad kuralları', async () => {
  const r = await (await B.owner.get('/api/warehouses')).json();
  expect(r).toEqual([]);
  const p = await ok(B.owner, '/api/products', { name: 'Tek depo', unit: 'adet', stock: 4 });
  expect((await (await B.owner.get(`/api/products/${p.id}`)).json()).depots).toEqual([]);
  const ek = await (await B.owner.get(`/api/products/${p.id}/ekstre?depo=1`)).json();
  expect(ek.entries.every((e: any) => e.depot === undefined)).toBe(true);
  expect((await B.owner.post('/api/warehouses', { data: { name: '  ' } })).status()).toBe(400);
  expect((await B.owner.post('/api/warehouses', { data: { name: 'ana depo' } })).status()).toBe(409);
  await depot('İzmir', B);
  expect((await B.owner.post('/api/warehouses', { data: { name: 'izmir' } })).status()).toBe(409);
});

test('alış: seçilen depoya girer; depo değişince taşınır; depo gönderilmezse kalır; silinince geri alınır', async () => {
  const d = await depot('Alış deposu');
  const p = await product('Alınan', 10);
  const items = [{ productId: p.id, qty: 5, unitPrice: 10 }];
  const pur = await ok(A.owner, '/api/purchases', { supplierId: s.id, currency: 'TRY', warehouseId: d.id, items });
  expect(await where('products', p.id)).toEqual({ toplam: 15, 'Ana Depo': 10, 'Alış deposu': 5 });
  await ok(A.owner, `/api/purchases/${pur.id}`, { supplierId: s.id, currency: 'TRY', items: [{ productId: p.id, qty: 7, unitPrice: 10 }] }, 'put');
  expect(await where('products', p.id)).toEqual({ toplam: 17, 'Ana Depo': 10, 'Alış deposu': 7 });
  await ok(A.owner, `/api/purchases/${pur.id}`, { supplierId: s.id, currency: 'TRY', warehouseId: '', items }, 'put');
  expect(await where('products', p.id)).toEqual({ toplam: 15, 'Ana Depo': 15 });
  await ok(A.owner, `/api/purchases/${pur.id}`, { supplierId: s.id, currency: 'TRY', warehouseId: d.id, items }, 'put');
  expect((await A.owner.delete(`/api/purchases/${pur.id}`)).ok()).toBeTruthy();
  expect(await where('products', p.id)).toEqual({ toplam: 10, 'Ana Depo': 10 });
});

test('satış ve iade: seçilen depodan çıkar, iade seçilen depoya girer, düzenleme ve silme doğru depoya döner', async () => {
  const d = await depot('Satış deposu');
  const p = await product('Satılan', 0);
  await ok(A.owner, `/api/products/${p.id}/stok`, { delta: 20, warehouseId: d.id });
  expect(await where('products', p.id)).toEqual({ toplam: 20, 'Satış deposu': 20 });
  const line = (quantity: number) => [{ productId: p.id, description: 'Satılan', quantity, unitPrice: 100 }];
  const inv = await ok(A.owner, '/api/invoices', { customerId: c.id, currency: 'TRY', warehouseId: d.id, items: line(6) });
  expect(await where('products', p.id)).toEqual({ toplam: 14, 'Satış deposu': 14 });
  const got = await (await A.owner.get(`/api/invoices/${inv.id}`)).json();
  expect(got.warehouse).toMatchObject({ id: d.id, name: 'Satış deposu' });
  await ok(A.owner, `/api/invoices/${inv.id}`, { customerId: c.id, currency: 'TRY', items: line(4) }, 'put');
  expect(await where('products', p.id)).toEqual({ toplam: 16, 'Satış deposu': 16 });
  await ok(A.owner, '/api/invoices', { customerId: c.id, currency: 'TRY', isReturn: true, items: line(1) });
  expect(await where('products', p.id)).toEqual({ toplam: 17, 'Ana Depo': 1, 'Satış deposu': 16 });
  expect((await A.owner.delete(`/api/invoices/${inv.id}`)).ok()).toBeTruthy();
  expect(await where('products', p.id)).toEqual({ toplam: 21, 'Ana Depo': 1, 'Satış deposu': 20 });
  // Hareketlerde depo adı görünür
  const ek = await (await A.owner.get(`/api/products/${p.id}/ekstre?depo=1`)).json();
  expect(ek.depots.filter((d: any) => d.quantity).map((d: any) => [d.name, d.quantity])).toEqual([['Ana Depo', 1], ['Satış deposu', 20]]);
  expect(ek.entries.map((e: any) => [e.type, e.qty, e.depot])).toEqual(expect.arrayContaining([['iade', 1, 'Ana Depo'], ['stok_ayar', 20, 'Satış deposu']]));
});

test('üretim: ürün bir depoya girer, hammadde başka depodan düşer', async () => {
  const urunDepo = await depot('Mamul'); const hamDepo = await depot('Hammadde deposu');
  const m = await material('Kumaş', 100);
  await ok(A.owner, '/api/depo-tasima', { fromId: 'ana', toId: hamDepo.id, items: [{ materialId: m.id, quantity: 60 }] });
  const p = await ok(A.owner, '/api/product-costs', { name: 'Gömlek', currency: 'TRY', unitPrice: 500, laborCostPerPair: 0, extraCosts: [], parts: [{ materialId: m.id, name: 'Gövde', gramsPerPiece: 0, wasteRate: 0, quantity: 2 }] });
  const before = (await prisma.company.findUniqueOrThrow({ where: { id: A.companyId } })).materialDeduction;
  await prisma.company.update({ where: { id: A.companyId }, data: { materialDeduction: 'PRODUCTION' } });
  try {
    await ok(A.owner, `/api/products/${p.id}/uretim`, { quantity: 10, warehouseId: urunDepo.id, materialWarehouseId: hamDepo.id });
    expect(await where('products', p.id)).toEqual({ toplam: 10, Mamul: 10 });
    expect(await where('materials', m.id)).toEqual({ toplam: 80, 'Ana Depo': 40, 'Hammadde deposu': 40 });
    // Geri alınınca ikisi de çıktığı depoya döner
    const [entry] = (await (await A.owner.get(`/api/products/${p.id}/uretim`)).json()).entries;
    expect((await A.owner.delete(`/api/products/${p.id}/uretim/${entry.id}`)).ok()).toBeTruthy();
    expect(await where('products', p.id)).toEqual({ toplam: 0 });
    expect(await where('materials', m.id)).toEqual({ toplam: 100, 'Ana Depo': 40, 'Hammadde deposu': 60 });
  } finally { await prisma.company.update({ where: { id: A.companyId }, data: { materialDeduction: before } }); }
});

test('fasoncuya gönder ve geri al: seçilen depo değişir', async () => {
  const d = await depot('Fason deposu');
  const m = await material('Deri', 50);
  const f = await ok(A.owner, '/api/subcontractors', { name: 'Fasoncu' });
  await ok(A.owner, `/api/materials/${m.id}/send-to-subcontractor`, { subcontractorId: f.id, quantity: 20 });
  expect(await where('materials', m.id)).toEqual({ toplam: 30, 'Ana Depo': 30 });
  await ok(A.owner, `/api/materials/${m.id}/receive-from-subcontractor`, { subcontractorId: f.id, quantity: 5, warehouseId: d.id });
  expect(await where('materials', m.id)).toEqual({ toplam: 35, 'Ana Depo': 30, 'Fason deposu': 5 });
  // Sayım: yalnız seçilen deponun miktarı yazılır
  await ok(A.owner, `/api/materials/${m.id}/stok`, { type: 'stok_guncelleme', absoluteValue: 8, warehouseId: d.id });
  expect(await where('materials', m.id)).toEqual({ toplam: 38, 'Ana Depo': 30, 'Fason deposu': 8 });
});

test('taşıma: toplam değişmez, yetersiz stok kaydedilmez, geri alınır', async () => {
  const d = await depot('Şube');
  const p = await product('Taşınan', 10);
  const move = (quantity: number, fromId = 'ana', toId = d.id) => A.owner.post('/api/depo-tasima', { data: { fromId, toId, items: [{ productId: p.id, quantity }] } });
  const r = await move(4);
  expect(r.status(), await r.text()).toBe(201);
  expect(await where('products', p.id)).toEqual({ toplam: 10, 'Ana Depo': 6, Şube: 4 });
  const over = await move(7);
  expect(over.status()).toBe(409);
  expect((await over.json()).error).toContain('6 çift');
  expect((await move(1, 'ana', 'ana')).status()).toBe(400);
  expect((await move(0)).status()).toBe(400);
  expect((await move(5, d.id, 'ana')).status()).toBe(409);
  // Aynı anda iki taşıma stoğu eksiye düşürmez
  const both = await Promise.all([move(4), move(4)]);
  expect(both.map(x => x.status()).sort()).toEqual([201, 409]);
  expect(await where('products', p.id)).toEqual({ toplam: 10, 'Ana Depo': 2, Şube: 8 });
  const { id } = await r.json();
  expect((await A.owner.delete(`/api/depo-tasima/${id}`)).ok()).toBeTruthy();
  expect(await where('products', p.id)).toEqual({ toplam: 10, 'Ana Depo': 6, Şube: 4 });
  expect((await A.owner.delete(`/api/depo-tasima/${id}`)).status()).toBe(404);
});

test('depo silme: doluyken olmaz, geçmişi varsa kapanır, hiç kullanılmadıysa silinir', async () => {
  const d = await depot('Geçici'); const empty = await depot('Boş');
  const p = await product('Kalan', 5);
  await ok(A.owner, '/api/depo-tasima', { fromId: 'ana', toId: d.id, items: [{ productId: p.id, quantity: 5 }] });
  expect((await A.owner.delete(`/api/warehouses/${d.id}`)).status()).toBe(409);
  await ok(A.owner, '/api/depo-tasima', { fromId: d.id, toId: 'ana', items: [{ productId: p.id, quantity: 5 }] });
  expect(await (await A.owner.delete(`/api/warehouses/${d.id}`)).json()).toEqual({ result: 'archived' });
  expect(await (await A.owner.delete(`/api/warehouses/${empty.id}`)).json()).toEqual({ result: 'deleted' });
  expect((await A.owner.delete('/api/warehouses/ana')).status()).toBe(400);
  expect((await (await A.owner.get('/api/warehouses')).json()).map((x: any) => x.name)).not.toContain('Geçici');
  const r = await A.owner.post('/api/purchases', { data: { supplierId: s.id, currency: 'TRY', warehouseId: d.id, items: [{ productId: p.id, qty: 1, unitPrice: 1 }] } });
  expect(r.status()).toBe(400);
  await ok(A.owner, `/api/warehouses/${d.id}`, { archived: false }, 'patch');
  expect((await (await A.owner.get('/api/warehouses')).json()).map((x: any) => x.name)).toContain('Geçici');
});

test('başka firmanın deposu kullanılamaz; görüntüleyici ve izinsiz kullanıcı değiştiremez', async () => {
  const other = await depot('B deposu', B);
  const p = await product('Korunan', 5);
  expect((await A.owner.get(`/api/warehouses/${other.id}`)).status()).toBe(404);
  expect((await A.owner.patch(`/api/warehouses/${other.id}`, { data: { name: 'x' } })).status()).toBe(404);
  expect((await A.owner.delete(`/api/warehouses/${other.id}`)).status()).toBe(404);
  for (const [url, data] of [
    [`/api/products/${p.id}/stok`, { delta: 1 }],
    [`/api/products/${p.id}/uretim`, { quantity: 1 }],
    ['/api/purchases', { supplierId: s.id, currency: 'TRY', items: [{ productId: p.id, qty: 1, unitPrice: 1 }] }],
    ['/api/invoices', { customerId: c.id, currency: 'TRY', items: [{ productId: p.id, description: 'x', quantity: 1, unitPrice: 1 }] }],
  ] as const) expect((await A.owner.post(url, { data: { ...data, warehouseId: other.id } })).status(), url).toBe(404);
  expect((await A.owner.post('/api/depo-tasima', { data: { fromId: 'ana', toId: other.id, items: [{ productId: p.id, quantity: 1 }] } })).status()).toBe(404);
  expect(await where('products', p.id)).toEqual({ toplam: 5, 'Ana Depo': 5 });

  const viewer = await loggedIn(await createUser(A.companyId, 'depo-izleyen', 'VIEWER'));
  expect((await viewer.post('/api/warehouses', { data: { name: 'Olmaz' } })).status()).toBe(403);
  await viewer.dispose();
  const seller = await loggedIn(await createUser(A.companyId, 'depo-satisci', 'EDITOR', ['invoices', 'customers']));
  expect((await seller.post('/api/warehouses', { data: { name: 'Olmaz' } })).status()).toBe(403);
  // Satış ekranında depo seçebilmesi için listeyi görür
  expect((await seller.get('/api/warehouses')).ok()).toBeTruthy();
  await seller.dispose();
});
