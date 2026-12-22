import { test, expect, APIRequestContext } from '@playwright/test';
import { prisma, createCompany, cleanup } from '../security/helpers';

// Hammaddeci maliyet hesaplayıcısı: aylık vade farkı (%) ve vade (ay) kaydı.

let A: { companyId: string; owner: APIRequestContext };
let B: { companyId: string; owner: APIRequestContext };

test.beforeAll(async () => {
  A = await createCompany('vade');
  B = await createCompany('vade-b');
});
test.afterAll(async () => { await cleanup(); });

const base = { name: 'Vadeli formül', kurUsd: 40, kurEur: 45, kdvRate: 0.2, items: [{ name: 'PU', qty: 1, currency: 'USD', unitPriceExVat: 2 }] };

test('oran ve ay kaydedilir, güncellenir; gönderilmezse korunur', async () => {
  const r = await A.owner.post('/api/hesaplayici', { data: { ...base, vadeOrani: 4, vadeAy: 6 } });
  expect(r.status(), await r.text()).toBe(201);
  const c = await r.json();
  expect([c.vadeOrani, c.vadeAy]).toEqual([4, 6]);

  let u = await A.owner.put(`/api/hesaplayici/${c.id}`, { data: { ...base, vadeOrani: '4,5', vadeAy: 7 } });
  expect(u.status(), await u.text()).toBe(200);
  expect(await (await A.owner.get(`/api/hesaplayici/${c.id}`)).json()).toMatchObject({ vadeOrani: 4.5, vadeAy: 7 });

  // Eski istemci alanları göndermez: değer korunur
  u = await A.owner.put(`/api/hesaplayici/${c.id}`, { data: base });
  expect(u.status()).toBe(200);
  const s = await prisma.materialCalculation.findUnique({ where: { id: c.id } });
  expect([s!.vadeOrani, s!.vadeAy]).toEqual([4.5, 7]);

  // Başka firma güncelleyemez
  expect((await B.owner.put(`/api/hesaplayici/${c.id}`, { data: { ...base, vadeAy: 1 } })).status()).toBe(404);
});

test('alan yoksa 0; geçersiz değer 400 ve kayıt değişmez', async () => {
  const c = await (await A.owner.post('/api/hesaplayici', { data: base })).json();
  expect([c.vadeOrani, c.vadeAy]).toEqual([0, 0]);
  expect((await A.owner.post('/api/hesaplayici', { data: { ...base, vadeOrani: 150 } })).status()).toBe(400);
  expect((await A.owner.post('/api/hesaplayici', { data: { ...base, vadeAy: 2.5 } })).status()).toBe(400);
  expect((await A.owner.put(`/api/hesaplayici/${c.id}`, { data: { ...base, vadeAy: 99 } })).status()).toBe(400);
  const s = await prisma.materialCalculation.findUnique({ where: { id: c.id }, include: { items: true } });
  expect(s!.vadeAy).toBe(0);
  expect(s!.items).toHaveLength(1); // 400'de kalemler silinmez
});
