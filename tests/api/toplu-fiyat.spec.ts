import { test, expect } from '@playwright/test';
import { prisma, createCompany, createUser, loggedIn, cleanup } from '../security/helpers';

// G-86: toplu fiyat değişikliği. Önizleme yazmaz; çakışmada hiçbir şey yazılmaz; geri alma sonradan değişene dokunmaz.
test.afterAll(async () => { await cleanup(); });

test('önizle, uygula, çakışma, geri al; firma ve yetki ayrımı', async () => {
  const a = await createCompany('fiyat'), b = await createCompany('fiyat-b');
  const mk = (companyId: string, name: string, unitPrice: number, currency = 'TRY') => prisma.product.create({ data: { companyId, name, unitPrice, currency } });
  const [p1, p2, p3, p4] = await Promise.all([mk(a.companyId, 'A1', 100), mk(a.companyId, 'A2', 96.25), mk(a.companyId, 'A3', 0), mk(a.companyId, 'A4', 10, 'USD')]);
  const other = await mk(b.companyId, 'B1', 100);
  const cust = await prisma.customer.create({ data: { companyId: a.companyId, name: 'Özel', currency: 'TRY' } });
  const sp = await prisma.customerProductPrice.create({ data: { companyId: a.companyId, customerId: cust.id, productId: p1.id, unitPrice: 80, currency: 'TRY' } });
  const price = async (id: string) => (await prisma.product.findUniqueOrThrow({ where: { id } })).unitPrice;
  const special = async () => (await prisma.customerProductPrice.findUniqueOrThrow({ where: { id: sp.id } })).unitPrice;
  const rule = { mode: 'percent', direction: 'up', value: '10', rounding: 0.01 };
  const post = (url: string, data: any, api = a.owner) => api.post(url, { data });
  const pick = (rows: any[]) => rows.filter(r => !r.skip).map(({ kind, id, old, new: n }) => ({ kind, id, old, new: n }));

  // Önizleme: özel fiyat varsayılan olarak girmez; hiçbir şey yazılmaz
  const ids = [p1.id, p2.id, p3.id, p4.id];
  const pv = await (await post('/api/price-changes/preview', { rule, productIds: ids })).json();
  expect(pv.rows.map((r: any) => [r.name, r.old, r.new, r.skip])).toEqual([['A1', 100, 110, null], ['A2', 96.25, 105.88, null], ['A3', 0, 0, 'Fiyatı girilmemiş'], ['A4', 10, 11, null]]);
  const full = { rule, productIds: ids, includeCustomer: true };
  const pv2 = await (await post('/api/price-changes/preview', full)).json();
  expect(pv2.rows.filter((r: any) => r.kind === 'customer')).toMatchObject([{ customerName: 'Özel', old: 80, new: 88 }]);
  expect(await price(p1.id)).toBe(100);

  // Geçersiz istekler
  for (const [data, status] of [[{ rule, productIds: [] }, 400], [{ rule: { ...rule, value: 'x' }, productIds: ids }, 400], [{ rule: { ...rule, mode: 'amount' }, productIds: ids }, 400],
    [{ rule, productIds: [other.id] }, 409], [null, 400]] as const) expect((await post('/api/price-changes/preview', data)).status(), JSON.stringify(data)).toBe(status);
  // Onaylanmayan / uydurma yeni fiyat, aynı satır iki kez, boş seçim
  const rows = pick(pv2.rows);
  expect((await post('/api/price-changes', { ...full, rows: [{ ...rows[0], new: 1 }] })).status()).toBe(409);
  expect((await post('/api/price-changes', { ...full, rows: [rows[0], rows[0]] })).status()).toBe(409);
  expect((await post('/api/price-changes', { ...full, rows: [] })).status()).toBe(400);
  expect((await post('/api/price-changes', { ...full, rows: [{ kind: 'product', id: other.id, old: 100, new: 110 }] })).status()).toBe(409);

  // Önizlemeden sonra bir fiyat değişti: hiçbiri yazılmaz
  await prisma.product.update({ where: { id: p2.id }, data: { unitPrice: 97 } });
  expect((await post('/api/price-changes', { ...full, rows })).status()).toBe(409);
  expect([await price(p1.id), await price(p2.id), await special()]).toEqual([100, 97, 80]);
  await prisma.product.update({ where: { id: p2.id }, data: { unitPrice: 96.25 } });

  // Çift tıklama: yalnız biri yazılır
  const both = await Promise.all([post('/api/price-changes', { ...full, rows }), post('/api/price-changes', { ...full, rows })]);
  expect(both.map(r => r.status()).sort()).toEqual([201, 409]);
  const done = await both.find(r => r.status() === 201)!.json();
  expect(done).toMatchObject({ count: 4, summary: '%10 artış' });
  expect([await price(p1.id), await price(p2.id), await price(p3.id), await price(p4.id), await special(), await price(other.id)]).toEqual([110, 105.88, 0, 11, 88, 100]);

  // Geçmiş; başka firma ve yetkisiz kullanıcı göremez, geri alamaz
  expect(await (await a.owner.get('/api/price-changes')).json()).toMatchObject([{ id: done.id, count: 4, revertedAt: null }]);
  expect((await (await a.owner.get(`/api/price-changes/${done.id}`)).json()).items).toHaveLength(4);
  expect(await (await b.owner.get('/api/price-changes')).json()).toEqual([]);
  expect((await b.owner.get(`/api/price-changes/${done.id}`)).status()).toBe(404);
  expect((await post(`/api/price-changes/${done.id}/revert`, {}, b.owner)).status()).toBe(404);
  const noPerm = await loggedIn(await createUser(a.companyId, 'fiyat-ed', 'EDITOR', ['invoices'])), viewer = await loggedIn(await createUser(a.companyId, 'fiyat-iz', 'VIEWER', ['products']));
  expect((await noPerm.get('/api/price-changes')).status()).toBe(403);
  expect((await viewer.get('/api/price-changes')).status()).toBe(200);
  for (const [api, url] of [[noPerm, '/api/price-changes'], [viewer, '/api/price-changes'], [viewer, `/api/price-changes/${done.id}/revert`]] as const) expect((await post(url, { ...full, rows }, api)).status()).toBe(403);
  await noPerm.dispose(); await viewer.dispose();

  // Geri al: sonradan elle değişen ürün ve özel fiyat olduğu gibi kalır
  await prisma.product.update({ where: { id: p2.id }, data: { unitPrice: 120 } });
  const rv = await Promise.all([post(`/api/price-changes/${done.id}/revert`, {}), post(`/api/price-changes/${done.id}/revert`, {})]);
  expect(rv.map(r => r.status()).sort()).toEqual([200, 409]);
  expect(await rv.find(r => r.ok())!.json()).toEqual({ reverted: 3, kept: ['A2'] });
  expect([await price(p1.id), await price(p2.id), await price(p4.id), await special()]).toEqual([100, 120, 10, 80]);
  expect((await post(`/api/price-changes/${done.id}/revert`, {})).status()).toBe(409);

  // Tutar: tek döviz; hepsi sonradan değiştiyse geri alma reddedilir ve kayıt açık kalır
  const amount = { rule: { ...rule, mode: 'amount', direction: 'down', value: '1,50' }, productIds: [p4.id] };
  const r4 = pick((await (await post('/api/price-changes/preview', amount)).json()).rows);
  const d4 = await (await post('/api/price-changes', { ...amount, rows: r4 })).json();
  expect([await price(p4.id), d4.summary]).toEqual([8.5, '1,5 USD indirim']);
  await prisma.product.update({ where: { id: p4.id }, data: { unitPrice: 9 } });
  expect((await post(`/api/price-changes/${d4.id}/revert`, {})).status()).toBe(409);
  expect((await prisma.priceChange.findUniqueOrThrow({ where: { id: d4.id } })).revertedAt).toBeNull();
});
