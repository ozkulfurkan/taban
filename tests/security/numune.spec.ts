import { test, expect, APIRequestContext } from '@playwright/test';
import { prisma, RUN, createCompany, createUser, loggedIn, cleanup } from './helpers';

// Numune takibi: firma ayrımı, stok düş / geri ekle, ücretli numunede cari, aday → müşteri,
// siparişe dönüş, rapor oranı, hammaddecide kg, rol kuralları. Sahte veri.

let A: { companyId: string; owner: APIRequestContext };
let B: { companyId: string; owner: APIRequestContext };
let M: { companyId: string; owner: APIRequestContext };

test.beforeAll(async () => {
  A = await createCompany('nmn-a');
  B = await createCompany('nmn-b');
  M = await createCompany('nmn-m');
  await prisma.company.update({ where: { id: M.companyId }, data: { companyType: 'MATERIAL_SUPPLIER' } });
});
test.afterAll(async () => { await cleanup(); });

const stockOf = async (id: string) => (await prisma.product.findUniqueOrThrow({ where: { id } })).stock;

async function post(api: APIRequestContext, url: string, data: any, status = 200) {
  const r = await api.post(url, { data });
  expect(r.status(), `${url} ${await r.text()}`).toBe(status);
  return r.json();
}

test('tabancı: numaralı numune gönderilir, stok düşer, cari değişmez; iptalde stok geri gelir', async () => {
  const product = await prisma.product.create({ data: { companyId: A.companyId, name: `Numune Taban ${RUN}`, code: 'NT-1', unit: 'çift', stock: 100, sizes: ['38', '39', '40'] } });
  const customer = await prisma.customer.create({ data: { companyId: A.companyId, name: `Numune Müşteri ${RUN}`, currency: 'TRY' } });

  const s = await post(A.owner, '/api/samples', {
    customerId: customer.id, items: [{ productId: product.id, color: 'Siyah', sizes: { '38': 2, '39': 1 } }],
  }, 201);
  expect(s.no).toMatch(/^NMN-\d{4}-\d{4}$/);
  expect(s.status).toBe('REQUESTED');
  expect(s.items[0]).toMatchObject({ quantity: 3, unit: 'çift', color: 'Siyah', description: `NT-1 · ${product.name}` });
  expect(await stockOf(product.id)).toBe(100); // talepte stok değişmez

  const sent = await post(A.owner, `/api/samples/${s.id}/status`, { action: 'send', carrier: 'Kargo X' });
  expect(sent).toMatchObject({ status: 'SENT', stockDeducted: true, carrier: 'Kargo X', invoiceId: null });
  expect(await stockOf(product.id)).toBe(97);
  const adj = await prisma.productStockAdjustment.findMany({ where: { productId: product.id } });
  expect(adj).toHaveLength(1);
  expect(adj[0]).toMatchObject({ delta: -3, type: 'numune' });

  // İkinci gönder isteği reddedilir, stok iki kez düşmez
  await post(A.owner, `/api/samples/${s.id}/status`, { action: 'send' }, 409);
  expect(await stockOf(product.id)).toBe(97);

  const bal = await (await A.owner.get(`/api/customers/${customer.id}`)).json();
  expect(bal.balance).toBe(0);
  expect(await prisma.invoice.count({ where: { customerId: customer.id } })).toBe(0);

  // Gönderilmiş numune düzenlenemez, silinemez
  expect((await A.owner.put(`/api/samples/${s.id}`, { data: { items: [{ description: 'X', quantity: 1 }] } })).status()).toBe(409);
  expect((await A.owner.delete(`/api/samples/${s.id}`)).status()).toBe(409);

  await post(A.owner, `/api/samples/${s.id}/status`, { action: 'cancel' });
  expect(await stockOf(product.id)).toBe(100);
});

test('stoktan düşme kapalıysa stok değişmez; geri geldi stoğu geri ekler', async () => {
  const product = await prisma.product.create({ data: { companyId: A.companyId, name: `Stoksuz ${RUN}`, unit: 'çift', stock: 10 } });
  const a = await post(A.owner, '/api/samples', { prospectName: 'Aday Firma', deductStock: false, sendNow: true, items: [{ productId: product.id, quantity: 2 }] }, 201);
  expect(a.status).toBe('SENT');
  expect(await stockOf(product.id)).toBe(10);

  const b = await post(A.owner, '/api/samples', { prospectName: 'Aday Firma', returnExpected: true, dueBackAt: '2026-01-02', sendNow: true, items: [{ productId: product.id, quantity: 4 }] }, 201);
  expect(await stockOf(product.id)).toBe(6);
  const list = await (await A.owner.get('/api/samples?status=iade-gecikti')).json();
  expect(list.items.map((x: any) => x.id)).toContain(b.id);
  expect(list.counts.overdue).toBeGreaterThanOrEqual(1);
  const r = await post(A.owner, `/api/samples/${b.id}/status`, { action: 'return' });
  expect(r.returnedAt).toBeTruthy();
  expect(await stockOf(product.id)).toBe(10);
  await post(A.owner, `/api/samples/${b.id}/status`, { action: 'return' }, 409);
});

test('ücretli numune: satış faturası kesilir, müşteri borçlanır, stok bir kez düşer', async () => {
  const product = await prisma.product.create({ data: { companyId: A.companyId, name: `Ücretli ${RUN}`, unit: 'çift', stock: 50 } });
  const customer = await prisma.customer.create({ data: { companyId: A.companyId, name: `Ücretli Müşteri ${RUN}`, currency: 'TRY' } });
  // Aday için ücretli numune açılamaz
  await post(A.owner, '/api/samples', { prospectName: 'X', charged: true, items: [{ description: 'Y', quantity: 1 }] }, 400);

  const s = await post(A.owner, '/api/samples', { customerId: customer.id, charged: true, items: [{ productId: product.id, quantity: 4 }] }, 201);
  // Fiyat girilmeden gönderilemez
  const noPrice = await A.owner.post(`/api/samples/${s.id}/status`, { data: { action: 'send' } });
  expect(noPrice.status()).toBe(400);
  expect((await noPrice.json()).error).toMatch(/fiyat/);
  await A.owner.put(`/api/samples/${s.id}`, { data: { items: [{ productId: product.id, quantity: 4, unitPrice: '12,5' }] } });

  const sent = await post(A.owner, `/api/samples/${s.id}/status`, { action: 'send', vatRate: 0 });
  expect(sent.invoiceId).toBeTruthy();
  expect(sent.stockDeducted).toBe(false);
  expect(await stockOf(product.id)).toBe(46);
  const inv = await prisma.invoice.findUniqueOrThrow({ where: { id: sent.invoiceId } });
  expect(inv.total).toBe(50);
  expect(inv.notes).toContain(s.no);
  const bal = await (await A.owner.get(`/api/customers/${customer.id}`)).json();
  expect(bal.balance).toBe(50);
  // Ücretli numunede iptal / geri geldi yok (iade faturası ile yapılır)
  await post(A.owner, `/api/samples/${s.id}/status`, { action: 'cancel' }, 409);
  await post(A.owner, `/api/samples/${s.id}/status`, { action: 'return' }, 409);
  expect((await A.owner.delete(`/api/samples/${s.id}`)).status()).toBe(409);
});

test('aday müşteriye çevrilir; aynı adaya giden diğer numuneler de bağlanır', async () => {
  const name = `Aday Ayakkabı ${RUN}`;
  const s1 = await post(A.owner, '/api/samples', { prospectName: name, prospectPhone: '05000000000', items: [{ description: 'Spor taban', quantity: 2 }] }, 201);
  const s2 = await post(A.owner, '/api/samples', { prospectName: name.toLowerCase(), items: [{ description: 'Klasik', quantity: 1 }] }, 201);
  const r = await post(A.owner, `/api/samples/${s1.id}/convert-customer`, {});
  const c = await prisma.customer.findUniqueOrThrow({ where: { id: r.customerId } });
  expect(c).toMatchObject({ companyId: A.companyId, name, phone: '05000000000' });
  expect((await prisma.sample.findUniqueOrThrow({ where: { id: s2.id } })).customerId).toBe(c.id);
  await post(A.owner, `/api/samples/${s1.id}/convert-customer`, {}, 409);
});

test('siparişe dönüş ve rapor: müşteri bazında oran, ürün filtresi', async () => {
  const p1 = await prisma.product.create({ data: { companyId: A.companyId, name: `Rapor Taban ${RUN}`, code: `RT${RUN}`, unit: 'çift', stock: 100 } });
  const customer = await prisma.customer.create({ data: { companyId: A.companyId, name: `Rapor Müşteri ${RUN}`, currency: 'TRY' } });
  const s1 = await post(A.owner, '/api/samples', { customerId: customer.id, sendNow: true, items: [{ productId: p1.id, quantity: 2, unitCost: 5 }] }, 201);
  await post(A.owner, '/api/samples', { customerId: customer.id, sendNow: true, items: [{ productId: p1.id, quantity: 1 }] }, 201);
  await post(A.owner, '/api/samples', { customerId: customer.id, items: [{ productId: p1.id, quantity: 1 }] }, 201);

  const order = await post(A.owner, '/api/orders', { customerId: customer.id, productId: p1.id, productCode: `RT${RUN}`, color: 'Siyah', sizeDistribution: { '38': 10 } }, 201);
  const o = await post(A.owner, `/api/samples/${s1.id}/status`, { action: 'order', orderId: order.id });
  expect(o).toMatchObject({ status: 'ORDERED', orderId: order.id });

  // Başka müşterinin siparişi bağlanamaz
  const other = await prisma.customer.create({ data: { companyId: A.companyId, name: `Diğer ${RUN}` } });
  const s4 = await post(A.owner, '/api/samples', { customerId: other.id, sendNow: true, items: [{ description: 'X', quantity: 1 }] }, 201);
  await post(A.owner, `/api/samples/${s4.id}/status`, { action: 'order', orderId: order.id }, 400);

  const rep = await (await A.owner.get('/api/samples/report?groupBy=customer')).json();
  const row = rep.rows.find((r: any) => r.key === customer.id);
  // İkinci numune de aynı ürünün siparişinden önce gönderildi → ikisi de dönmüş sayılır
  expect(row).toMatchObject({ sent: 2, converted: 2, rate: 100, waiting: 1, quantity: 3, cost: 10 });

  const byProduct = await (await A.owner.get(`/api/samples?productId=${p1.id}&status=all`)).json();
  expect(byProduct.total).toBe(3);
  const byCustomer = await (await A.owner.get(`/api/samples?customerId=${customer.id}&status=bekleyen`)).json();
  expect(byCustomer.total).toBe(1);
});

test('hammaddeci: kg ondalık, numara ve renk alınmaz, stok kg düşer', async () => {
  const mat = await prisma.product.create({ data: { companyId: M.companyId, name: `PU Hammadde ${RUN}`, unit: 'kg', stock: 10 } });
  const s = await post(M.owner, '/api/samples', {
    prospectName: 'Kg Aday', sendNow: true, items: [{ productId: mat.id, quantity: '2,5', sizes: { '38': 3 }, color: 'Beyaz' }],
  }, 201);
  expect(s.items[0]).toMatchObject({ quantity: 2.5, unit: 'kg', sizes: null, color: null });
  expect(await stockOf(mat.id)).toBe(7.5);
  const rep = await (await M.owner.get('/api/samples/report?groupBy=product')).json();
  expect(rep.rows.find((r: any) => r.key === mat.id)).toMatchObject({ quantity: 2.5, unit: 'kg', sent: 1 });
});

test('firma ayrımı: başka firmanın numunesi, ürünü ve müşterisi kullanılamaz', async () => {
  const s = await post(A.owner, '/api/samples', { prospectName: 'Gizli', items: [{ description: 'X', quantity: 1 }] }, 201);
  for (const r of [
    await B.owner.get(`/api/samples/${s.id}`),
    await B.owner.put(`/api/samples/${s.id}`, { data: { notes: 'x' } }),
    await B.owner.post(`/api/samples/${s.id}/status`, { data: { action: 'send' } }),
    await B.owner.post(`/api/samples/${s.id}/convert-customer`, { data: {} }),
    await B.owner.delete(`/api/samples/${s.id}`),
  ]) expect(r.status()).toBe(404);
  const list = await (await B.owner.get('/api/samples?status=all')).json();
  expect(list.items.map((x: any) => x.id)).not.toContain(s.id);

  const aProduct = await prisma.product.create({ data: { companyId: A.companyId, name: `A ürünü ${RUN}`, unit: 'çift', stock: 5 } });
  const aCustomer = await prisma.customer.create({ data: { companyId: A.companyId, name: `A müşterisi ${RUN}` } });
  expect((await B.owner.post('/api/samples', { data: { prospectName: 'X', items: [{ productId: aProduct.id, quantity: 1 }] } })).status()).toBe(404);
  expect((await B.owner.post('/api/samples', { data: { customerId: aCustomer.id, items: [{ description: 'X', quantity: 1 }] } })).status()).toBe(404);
  expect(await stockOf(aProduct.id)).toBe(5);
});

test('roller: izleyici yazamaz, editör silemez, yetkisiz kullanıcı göremez', async () => {
  const viewer = await loggedIn(await createUser(A.companyId, 'nmn-viewer', 'VIEWER', ['samples']));
  const editor = await loggedIn(await createUser(A.companyId, 'nmn-editor', 'EDITOR', ['samples']));
  const noPerm = await loggedIn(await createUser(A.companyId, 'nmn-noperm', 'EDITOR', ['customers']));
  expect((await viewer.get('/api/samples')).status()).toBe(200);
  expect((await viewer.post('/api/samples', { data: { prospectName: 'X', items: [{ description: 'X', quantity: 1 }] } })).status()).toBe(403);
  const s = await post(editor, '/api/samples', { prospectName: 'X', items: [{ description: 'X', quantity: 1 }] }, 201);
  expect((await editor.delete(`/api/samples/${s.id}`)).status()).toBe(403);
  expect((await noPerm.get('/api/samples')).status()).toBe(403);
  expect((await A.owner.delete(`/api/samples/${s.id}`)).status()).toBe(200);
});
