import { test, expect, APIRequestContext } from '@playwright/test';
import { prisma, RUN, createCompany, cleanup } from '../security/helpers';

// Makbuz silme ve çek iadesi: iade Borç Fişi yazmaz, ödemeyi siler. Müşteri çeki silinir (bakiye artar); tedarikçiye
// verilen çekte tedarikçi ödemesi silinir. Makbuz silinince çek ve ödeme aynı kayıtla geri gelir; silinen makbuz listede yok.
// İadeden sonra işlem gören çekte silme reddedilir. Çek düzenleme bağlı ödemeyi ve kasayı birlikte düzeltir.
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
const del = (id: string, owner = A.owner) => owner.post(`/api/receipts/${id}`, { data: { action: 'delete' } });
const balance = async (kind: 'customers' | 'suppliers', id: string) => (await (await A.owner.get(`/api/${kind}/${id}`)).json()).balance as number;
const listed = async (no: string) => ((await (await A.owner.get(`/api/receipts?q=${no}`)).json()).receipts as any[]).length;

test('müşteriye iade: çek silinir, bakiye artar, borç fişi yok; makbuz silinince çek ve bakiye geri gelir', async () => {
  const c = await cek(1000);
  const b0 = await balance('customers', cust);
  const { receipts } = await bulk({ action: 'return', ids: [c.id] });
  const rc = await prisma.receipt.findUniqueOrThrow({ where: { id: receipts[0].id } });
  expect(await prisma.cek.findUnique({ where: { id: c.id } })).toBeNull();
  expect(rc.paymentIds).toEqual([]);
  expect(await prisma.payment.count({ where: { customerId: cust, method: 'Borç Fişi' } })).toBe(0);
  expect(await balance('customers', cust)).toBe(b0 + 1000);
  expect(await listed(rc.no)).toBe(1);

  expect((await del(rc.id, B.owner)).status()).toBe(404);
  const r = await del(rc.id);
  expect(r.status(), await r.text()).toBe(200);
  const after = await prisma.cek.findUniqueOrThrow({ where: { id: c.id } });
  expect([after.durum, after.aciklama, after.tutar]).toEqual(['PORTFOY', 'ilk not', 1000]);
  expect(await balance('customers', cust)).toBe(b0);
  expect(await listed(rc.no)).toBe(0);
  expect((await del(rc.id)).status()).toBe(409);
});

test('tedarikçiden geri alma: ödeme silinir, çek portföye; makbuz silinince ödeme ve bağ geri gelir; yeniden verilmişse silme reddedilir', async () => {
  const c = await cek(2000);
  await bulk({ action: 'supplier', ids: [c.id], supplierId: sup });
  const pay = (await prisma.cek.findUniqueOrThrow({ where: { id: c.id } })).paymentId!;
  const b0 = await balance('suppliers', sup);
  const r1 = await bulk({ action: 'return', ids: [c.id] });
  expect((await prisma.cek.findUniqueOrThrow({ where: { id: c.id } })).durum).toBe('PORTFOY');
  expect(await prisma.payment.findUnique({ where: { id: pay } })).toBeNull();
  expect(await prisma.payment.count({ where: { supplierId: sup, method: 'Borç Fişi' } })).toBe(0);
  expect(await balance('suppliers', sup)).toBe(b0 + 2000);
  expect((await del(r1.receipts[0].id)).status()).toBe(200);
  const back = await prisma.cek.findUniqueOrThrow({ where: { id: c.id } });
  expect([back.durum, back.supplierId, back.paymentId]).toEqual(['TEDARIKCI_VERILDI', sup, pay]);
  expect((await prisma.payment.findUniqueOrThrow({ where: { id: pay } })).amount).toBe(2000);
  expect(await balance('suppliers', sup)).toBe(b0);

  const r2 = await bulk({ action: 'return', ids: [c.id] });
  await bulk({ action: 'supplier', ids: [c.id], supplierId: sup2 });
  const res = await del(r2.receipts[0].id);
  expect(res.status()).toBe(409);
  expect((await prisma.receipt.findUniqueOrThrow({ where: { id: r2.receipts[0].id } })).cancelledAt).toBeNull();
});

test('kendi çekimizin iadesi: ödeme (eski kayıt, bağsız) ve çek silinir; makbuz silinince ikisi de geri gelir', async () => {
  const seri = uniq('K');
  const own = await prisma.cek.create({ data: {
    companyId: A.companyId, supplierId: sup2, borclu: 'Kendi Firmamız', islem: 'Tedarikçiye Verilen Çek Kaydı', durum: 'TEDARIKCI_VERILDI',
    islemTarihi: new Date(), vadesi: new Date('2027-05-01'), tutar: 700, currency: 'TRY', seriNo: seri,
  } });
  const p = await A.owner.post('/api/payments', { data: { supplierId: sup2, amount: 700, currency: 'TRY', method: 'Çek', date: '2026-12-01', notes: `Çek No: ${seri} | Vade: 01.05.2027` } });
  expect(p.status(), await p.text()).toBeLessThan(300);
  const payId = (await prisma.payment.findFirstOrThrow({ where: { supplierId: sup2, notes: { contains: seri } } })).id;
  const b0 = await balance('suppliers', sup2);
  const r = await bulk({ action: 'return', ids: [own.id] });
  expect(await prisma.cek.findUnique({ where: { id: own.id } })).toBeNull();
  expect(await prisma.payment.findUnique({ where: { id: payId } })).toBeNull();
  expect(await balance('suppliers', sup2)).toBe(b0 + 700);
  expect((await del(r.receipts[0].id)).status()).toBe(200);
  expect((await prisma.cek.findUniqueOrThrow({ where: { id: own.id } })).paymentId).toBe(payId);
  expect(await prisma.payment.findUnique({ where: { id: payId } })).not.toBeNull();
  expect(await balance('suppliers', sup2)).toBe(b0);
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
