import { test, expect, request as pwRequest, APIRequestContext } from '@playwright/test';
import { prisma, RUN, BASE_URL, createCompany, cleanup } from '../security/helpers';

// Makbuz paylaşım linki: imzalı token; giriş gerektirmez, yalnız belgede basılan alanları döner.
// Bozuk / başka makbuza taşınmış imza ve silinen makbuz 404. Başka firmanın kullanıcısı makbuzun linkini alamaz.
let A: { companyId: string; owner: APIRequestContext };
let B: { companyId: string; owner: APIRequestContext };
let anon: APIRequestContext;
let cust: string;

test.beforeAll(async () => {
  A = await createCompany('makbuz-paylas');
  B = await createCompany('makbuz-paylas-b');
  cust = (await prisma.customer.create({ data: { companyId: A.companyId, name: `Paylaşım Müşterisi ${RUN}`, currency: 'TRY', phone: '05321234567' } })).id;
  anon = await pwRequest.newContext({ baseURL: BASE_URL, storageState: { cookies: [], origins: [] } });
});
test.afterAll(async () => { await anon?.dispose(); await cleanup(); });

async function receipt(amount: number) {
  const p = await A.owner.post('/api/payments', { data: { customerId: cust, amount, currency: 'TRY', method: 'Nakit', date: '2026-12-10' } });
  expect(p.ok(), await p.text()).toBeTruthy();
  const r = await A.owner.post('/api/receipts', { data: { type: 'TAHSILAT', customerId: cust, paymentIds: [(await p.json()).id] } });
  expect(r.status(), await r.text()).toBe(201);
  return r.json();
}
const tokenOf = (url: string) => url.split('/makbuz/')[1];

test('link giriş gerektirmez, belge alanlarını döner; sahte imza ve silinen makbuz 404', async () => {
  const r1 = await receipt(321);
  const r2 = await receipt(654);
  const d1 = await (await A.owner.get(`/api/receipts/${r1.id}`)).json();
  expect(d1.shareUrl).toMatch(/\/makbuz\/[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{32}$/);
  expect((await B.owner.get(`/api/receipts/${r1.id}`)).status()).toBe(404);

  const t1 = tokenOf(d1.shareUrl);
  const ok = await anon.get(`/api/public/receipt/${t1}`);
  expect(ok.status(), await ok.text()).toBe(200);
  expect(ok.headers()['cache-control']).toContain('no-store');
  const body = await ok.json();
  expect(body.doc.no).toBe(r1.no);
  expect(body.doc.lines[0].amount).toBe(321);
  expect(body.doc.party.name).toBe(`Paylaşım Müşterisi ${RUN}`);
  // İç kimlikler dönmez
  expect(JSON.stringify(body)).not.toContain(A.companyId);
  expect(JSON.stringify(body)).not.toContain(cust);

  // İmzayı başka makbuza taşımak, imzayı bozmak, biçimsiz token
  const sig = t1.split('.')[1];
  expect((await anon.get(`/api/public/receipt/${r2.id}.${sig}`)).status()).toBe(404);
  expect((await anon.get(`/api/public/receipt/${r1.id}.${'A'.repeat(32)}`)).status()).toBe(404);
  expect((await anon.get(`/api/public/receipt/${r1.id}`)).status()).toBe(404);

  // Silinen makbuzun linki açılmaz ve paylaşım linki verilmez
  expect((await A.owner.post(`/api/receipts/${r1.id}`, { data: { action: 'delete' } })).status()).toBe(200);
  expect((await anon.get(`/api/public/receipt/${t1}`)).status()).toBe(404);
  expect((await (await A.owner.get(`/api/receipts/${r1.id}`)).json()).shareUrl).toBeNull();
});
