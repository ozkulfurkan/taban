import { test, expect, APIRequestContext } from '@playwright/test';
import { prisma, RUN, createCompany, cleanup } from '../security/helpers';

// Makbuz iptali: çek iade makbuzu iptal edilince iade geri alınır (borç fişi silinir, çek eski yerine döner);
// iadeden sonra işlem gören çekte iptal reddedilir. Çek düzenleme bağlı ödemeyi ve kasayı birlikte düzeltir.
let A: { companyId: string; owner: APIRequestContext };
let B: { companyId: string; owner: APIRequestContext };
let cust: string; let sup: string; let sup2: string;

test.beforeAll(async () => {
  A = await createCompany('makbuz-iptal');
  B = await createCompany('makbuz-iptal-b');
  cust = (await prisma.customer.create({ data: { companyId: A.companyId, name: `Müşteri ${RUN}`, currency: 'TRY' } })).id;
  sup = (await prisma.supplier.create({ data: { companyId: A.companyId, name: `Tedarikçi ${RUN}`, currency: 'TRY' } })).id;
  sup2 = (await prisma.supplier.create({ data: { companyId: A.companyId, name: `Tedarikçi2 ${RUN}`, currency: 'TRY' } })).id;
});
test.afterAll(async () => { await cleanup(); });

const uniq = (p: string) => `${p}${Math.random().toString(36).slice(2, 7)}`;
async function cek(tutar: number, aciklama = 'ilk not') {
  const r = await A.owner.post('/api/cek', { data: { customerId: cust, borclu: 'Borçlu', cekSahibi: 'Sahip', tutar, currency: 'TRY', vadesi: '2027-03-01', seriNo: uniq('S'), aciklama } });
  expect(r.status(), await r.text()).toBe(201);
  return r.json();
}
const bulk = async (data: any) => { const r = await A.owner.post('/api/cek/bulk', { data: { note: uniq('n'), ...data } }); expect(r.status(), await r.text()).toBe(200); return r.json(); };
const cancel = (id: string, owner = A.owner) => owner.post(`/api/receipts/${id}`, { data: { action: 'cancel', reason: 'hatalı' } });

test('müşteriye iade makbuzu iptal: borç fişi silinir, çek portföye ve eski açıklamasına döner', async () => {
  const c = await cek(1000);
  const { receipts } = await bulk({ action: 'return', ids: [c.id] });
  const rc = await prisma.receipt.findUniqueOrThrow({ where: { id: receipts[0].id } });
  expect((await prisma.cek.findUniqueOrThrow({ where: { id: c.id } })).durum).toBe('IADE');
  expect((await cancel(rc.id, B.owner)).status()).toBe(404);
  const r = await cancel(rc.id);
  expect(r.status(), await r.text()).toBe(200);
  const after = await prisma.cek.findUniqueOrThrow({ where: { id: c.id } });
  expect([after.durum, after.aciklama]).toEqual(['PORTFOY', 'ilk not']);
  expect(await prisma.payment.count({ where: { id: { in: rc.paymentIds } } })).toBe(0);
  expect((await cancel(rc.id)).status()).toBe(409);
});

test('tedarikçiden geri alma iptal: çek tedarikçiye ve ödemesine döner; yeniden verilmişse iptal reddedilir', async () => {
  const c = await cek(2000);
  await bulk({ action: 'supplier', ids: [c.id], supplierId: sup });
  const pay = (await prisma.cek.findUniqueOrThrow({ where: { id: c.id } })).paymentId;
  const r1 = await bulk({ action: 'return', ids: [c.id] });
  expect((await prisma.cek.findUniqueOrThrow({ where: { id: c.id } })).durum).toBe('PORTFOY');
  expect((await cancel(r1.receipts[0].id)).status()).toBe(200);
  const back = await prisma.cek.findUniqueOrThrow({ where: { id: c.id } });
  expect([back.durum, back.supplierId, back.paymentId]).toEqual(['TEDARIKCI_VERILDI', sup, pay]);

  const r2 = await bulk({ action: 'return', ids: [c.id] });
  await bulk({ action: 'supplier', ids: [c.id], supplierId: sup2 });
  const res = await cancel(r2.receipts[0].id);
  expect(res.status()).toBe(409);
  expect((await prisma.receipt.findUniqueOrThrow({ where: { id: r2.receipts[0].id } })).cancelledAt).toBeNull();
});

test('çek düzenleme: tahsil edilmiş çekte kasa düzelir; verilmiş çekte ödeme ve notu güncellenir; makbuzlu çekte tutar değişmez', async () => {
  const acc = (await prisma.account.create({ data: { companyId: A.companyId, name: `Banka ${RUN}`, currency: 'TRY', balance: 0 } })).id;
  const c1 = await cek(500);
  await bulk({ action: 'collect', ids: [c1.id], accountId: acc });
  expect((await prisma.account.findUniqueOrThrow({ where: { id: acc } })).balance).toBe(500);
  let r = await A.owner.put(`/api/cek/${c1.id}`, { data: { tutar: 450, vadesi: '2027-04-10' } });
  expect(r.status(), await r.text()).toBe(200);
  expect((await prisma.account.findUniqueOrThrow({ where: { id: acc } })).balance).toBe(450);

  const c2 = await cek(800);
  await bulk({ action: 'supplier', ids: [c2.id], supplierId: sup });
  r = await A.owner.put(`/api/cek/${c2.id}`, { data: { tutar: 850, seriNo: 'YENI1', vadesi: '2027-05-05' } });
  expect(r.status(), await r.text()).toBe(200);
  const p = await prisma.payment.findUniqueOrThrow({ where: { id: (await prisma.cek.findUniqueOrThrow({ where: { id: c2.id } })).paymentId! } });
  expect(p.amount).toBe(850);
  expect(p.notes).toContain('Çek No: YENI1');
  expect(p.notes).toContain('Vade: 05.05.2027');

  const c3 = await cek(300);
  const m = await A.owner.post('/api/receipts', { data: { type: 'TAHSILAT', customerId: cust, cekIds: [c3.id] } });
  expect(m.status(), await m.text()).toBe(201);
  expect((await A.owner.put(`/api/cek/${c3.id}`, { data: { tutar: 310 } })).status()).toBe(409);
  expect((await A.owner.put(`/api/cek/${c3.id}`, { data: { vadesi: '2027-06-06' } })).status()).toBe(200);
  expect((await B.owner.put(`/api/cek/${c3.id}`, { data: { vadesi: '2027-06-06' } })).status()).toBe(404);
  expect((await A.owner.put(`/api/cek/${c3.id}`, { data: { tutar: -1 } })).status()).toBe(400);
});
