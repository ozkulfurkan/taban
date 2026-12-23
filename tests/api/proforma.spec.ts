import { test, expect, APIRequestContext } from '@playwright/test';
import { readFileSync } from 'fs';
import { prisma, RUN, createCompany, cleanup } from '../security/helpers';

// Proforma: satışa çevrilene kadar bakiyeye, stoğa, ekstreye, riske ve raporlara girmez; bir kez çevrilir.
test.describe.configure({ mode: 'serial' });
let A: { companyId: string; owner: APIRequestContext };
let B: { companyId: string; owner: APIRequestContext };
let customerId: string, otherId: string, productId: string, id: string, saleId: string;

test.beforeAll(async () => {
  A = await createCompany('proforma-a');
  B = await createCompany('proforma-b');
  customerId = (await prisma.customer.create({ data: { companyId: A.companyId, name: `Proforma Müşteri ${RUN}`, currency: 'TRY', riskLimit: 100000 } })).id;
  otherId = (await prisma.customer.create({ data: { companyId: A.companyId, name: `Başka Müşteri ${RUN}`, currency: 'USD' } })).id;
  productId = (await prisma.product.create({ data: { companyId: A.companyId, name: `Taban ${RUN}`, code: `PF-${RUN}`, unit: 'çift', stock: 100, unitPrice: 50 } })).id;
});
test.afterAll(async () => { await cleanup(); });

const today = () => new Date().toISOString().slice(0, 10);
const body = (o: any = {}) => ({ customerId, vatRate: 20, date: today(), paymentTerms: '%50 peşin', items: [{ productId, description: 'Taban', quantity: 10, unitPrice: 50, discount: 10 }], ...o });

/** Proformanın değiştirmemesi gereken her şey */
async function snapshot() {
  const y = new Date().getFullYear();
  const get = async (u: string) => { const r = await A.owner.get(u); expect(r.status(), u).toBe(200); return r.json(); };
  const [customer, risk, dash, invoices, list, product, moves] = await Promise.all([
    get(`/api/customers/${customerId}`), get(`/api/customers/${customerId}/risk`), get('/api/dashboard'), get('/api/invoices?limit=50'),
    get('/api/customers'), prisma.product.findUnique({ where: { id: productId }, select: { stock: true } }), prisma.invoice.aggregate({ where: { companyId: A.companyId }, _sum: { total: true }, _count: true }),
  ]);
  const strip = (v: any): any => JSON.parse(JSON.stringify(v, (k, x) => (/updatedAt|generatedAt|now|serverTime/i.test(k) ? undefined : x)));
  return strip({ customer, risk, dash, invoices, list, product, moves, y });
}

test('kayıt hiçbir bakiyeyi, stoğu ve raporu değiştirmez; numara ve tutar sunucuda', async () => {
  const before = await snapshot();
  const r = await A.owner.post('/api/proformas', { data: body() });
  expect(r.status(), await r.text()).toBe(201);
  const p = await r.json();
  id = p.id;
  expect(p.no).toBe(`PRF-${today().slice(0, 4)}-0001`);
  expect(p).toMatchObject({ subtotal: 450, vatAmount: 90, total: 540, currency: 'TRY', language: 'tr' });
  expect(p.items[0]).toMatchObject({ code: `PF-${RUN}`, unit: 'çift', total: 450 });
  expect(Math.round((Date.parse(p.validUntil) - Date.parse(p.date)) / 86400000)).toBeGreaterThanOrEqual(14);
  expect(await snapshot()).toEqual(before);
});

test('doğrulama: kalemsiz, yanlış döviz, geçersiz tarih, başka firmanın müşterisi ve ürünü', async () => {
  for (const [o, s] of [[{ items: [] }, 400], [{ currency: 'USD' }, 400], [{ date: '2026-02-30' }, 400], [{ validUntil: '2020-01-01' }, 400], [{ items: [{ description: 'x', quantity: -1, unitPrice: 5 }] }, 400]] as const) {
    expect((await A.owner.post('/api/proformas', { data: body(o) })).status(), JSON.stringify(o)).toBe(s);
  }
  expect([400, 403, 404]).toContain((await B.owner.post('/api/proformas', { data: body() })).status());
  expect(await prisma.proforma.count({ where: { companyId: B.companyId } })).toBe(0);
});

test('düzenleme tutarı günceller; PDF iki dilde açılır', async () => {
  const r = await A.owner.put(`/api/proformas/${id}`, { data: body({ language: 'en', items: [{ productId, description: 'Taban', quantity: 20, unitPrice: 50, discount: 0, sizes: { 38: 8, 39: 12 } }] }) });
  expect(r.status(), await r.text()).toBe(200);
  expect(await r.json()).toMatchObject({ subtotal: 1000, total: 1200, language: 'en' });
  for (const q of ['', '?lang=tr', '?lang=en']) {
    const pdf = await A.owner.get(`/api/proformas/${id}/pdf${q}`);
    expect(pdf.status()).toBe(200);
    expect((await pdf.body()).subarray(0, 5).toString()).toBe('%PDF-');
  }
});

test('başka firma göremez, değiştiremez, silemez, çeviremez', async () => {
  expect((await B.owner.get(`/api/proformas/${id}`)).status()).toBe(404);
  expect((await B.owner.get(`/api/proformas/${id}/pdf`)).status()).toBe(404);
  expect((await B.owner.post(`/api/proformas/${id}/mail`)).status()).toBe(404);
  expect((await B.owner.put(`/api/proformas/${id}`, { data: body() })).status()).toBe(404);
  expect((await B.owner.delete(`/api/proformas/${id}`)).status()).toBe(404);
  const bc = await prisma.customer.create({ data: { companyId: B.companyId, name: 'B', currency: 'TRY' } });
  const r = await B.owner.post('/api/invoices', { data: { customerId: bc.id, proformaId: id, items: [{ description: 'x', quantity: 1, unitPrice: 1 }] } });
  expect(r.status()).toBe(404);
  expect(await prisma.invoice.count({ where: { companyId: B.companyId } })).toBe(0);
  expect((await (await B.owner.get('/api/proformas')).json()).total).toBe(0);
});

test('başka müşteriye satış olarak çevrilemez', async () => {
  const r = await A.owner.post('/api/invoices', { data: { customerId: otherId, proformaId: id, items: [{ description: 'x', quantity: 1, unitPrice: 1 }] } });
  expect(r.status()).toBe(400);
});

test('eşzamanlı iki çevirmeden tek satış çıkar; bakiye ve stok satış kadar değişir', async () => {
  const sale = (quantity: number) => A.owner.post('/api/invoices', { data: { customerId, proformaId: id, vatRate: 20, items: [{ productId, description: 'Taban', quantity, unitPrice: 50 }] } });
  const rs = await Promise.all([sale(15), sale(16)]); // farklı içerik: mükerrer koruması değil, proforma bağı engeller
  const st = rs.map(r => r.status()).sort();
  expect(st[0]).toBeLessThan(300);
  expect(st[1]).toBe(409);
  const invs = await prisma.invoice.findMany({ where: { companyId: A.companyId } });
  expect(invs).toHaveLength(1);
  saleId = invs[0].id;
  const qty = Math.round(invs[0].subtotal / 50);
  expect((await prisma.product.findUnique({ where: { id: productId } }))!.stock).toBe(100 - qty);
  expect((await (await A.owner.get(`/api/invoices/${saleId}`)).json()).proforma).toMatchObject({ id });
});

test('çevrilmiş proforma değişmez ve silinmez; satış silinince yeniden açılır', async () => {
  expect((await A.owner.put(`/api/proformas/${id}`, { data: body() })).status()).toBe(409);
  expect((await A.owner.delete(`/api/proformas/${id}`)).status()).toBe(409);
  expect((await (await A.owner.get(`/api/proformas?customerId=${customerId}&open=1`)).json()).total).toBe(0);
  expect((await A.owner.delete(`/api/invoices/${saleId}`)).status()).toBe(200);
  expect((await prisma.proforma.findUnique({ where: { id } }))!.invoiceId).toBeNull();
  expect((await prisma.product.findUnique({ where: { id: productId } }))!.stock).toBe(100);
  expect((await A.owner.delete(`/api/proformas/${id}`)).status()).toBe(200);
});

test('e-posta: adres yoksa 400; varsa belge dilinde PDF ekiyle gider', async () => {
  const p = await (await A.owner.post('/api/proformas', { data: body({ notes: 'e-posta', language: 'en' }) })).json();
  expect((await A.owner.post(`/api/proformas/${p.id}/mail`)).status()).toBe(400);
  const box = process.env.NOTIFY_OUTBOX;
  if (box) {
    await prisma.customer.update({ where: { id: customerId }, data: { email: `pf-${RUN}@example.test` } });
    expect((await A.owner.post(`/api/proformas/${p.id}/mail`)).status()).toBe(200);
    const mail = readFileSync(box, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l)).filter(m => JSON.stringify(m.to ?? '').includes(`pf-${RUN}@`)).at(-1);
    expect(mail.subject).toContain('Proforma Invoice');
    expect(mail.html).toContain('Dear');
    expect(mail.html).not.toContain('Sayın');
    expect(mail.attachments[0]).toMatchObject({ filename: `${p.no}.pdf`, head: '%PDF-' });
  }
  const list = await (await A.owner.get(`/api/proformas?q=${encodeURIComponent(p.no)}`)).json();
  expect(list.items.map((x: any) => x.id)).toEqual([p.id]);
});
