import { test, expect, APIRequestContext } from '@playwright/test';
import { readFileSync, existsSync } from 'fs';
import { prisma, RUN, createCompany, createUser, loggedIn, newClient, cleanup } from '../security/helpers';

// Belgeyi e-postayla gönderme (ekstre, fatura, e-İrsaliye): PDF eki, alıcı, yetki ve sınır. Gönderim NOTIFY_OUTBOX'tan okunur.
// Gerçek e-posta gitmez; adresler example.test alan adındadır.
const OUTBOX = process.env.NOTIFY_OUTBOX;
test.skip(!OUTBOX, 'NOTIFY_OUTBOX tanımlı olmalı (sunucu ile aynı)');
test.describe.configure({ mode: 'serial' });

type Att = { filename: string; size: number; contentType?: string; head: string };
type Mail = { kind: string; to?: string | string[]; subject?: string; html?: string; text?: string; replyTo?: string | null; attachments?: Att[] };
const count = () => (OUTBOX && existsSync(OUTBOX) ? readFileSync(OUTBOX, 'utf8').split('\n').filter(Boolean).length : 0);
const after = (n: number): Mail[] => (OUTBOX && existsSync(OUTBOX) ? readFileSync(OUTBOX, 'utf8').split('\n').filter(Boolean).slice(n).map(l => JSON.parse(l)) : []);
const lastMail = (n: number) => after(n).filter(m => m.kind === 'mail').at(-1)!;

let A: { companyId: string; owner: APIRequestContext; ownerEmail: string };
let B: { companyId: string; owner: APIRequestContext; ownerEmail: string };
let customerId: string, noMailCustomerId: string, supplierId: string;
const custMail = `musteri-${RUN}@example.test`;
const suppMail = `tedarikci-${RUN}@example.test`;

test.beforeAll(async () => {
  A = await createCompany('mail-a');
  B = await createCompany('mail-b');
  customerId = (await prisma.customer.create({ data: { companyId: A.companyId, name: `Mail Müşteri ${RUN}`, currency: 'TRY', email: `${custMail}; ikinci-${RUN}@example.test` } })).id;
  noMailCustomerId = (await prisma.customer.create({ data: { companyId: A.companyId, name: `Postasız Müşteri ${RUN}`, currency: 'TRY' } })).id;
  supplierId = (await prisma.supplier.create({ data: { companyId: A.companyId, name: `Mail Tedarikçi ${RUN}`, email: suppMail } })).id;
});
test.afterAll(async () => { await cleanup(); });

const expectPdf = (m: Mail, to: string, minSize = 500) => {
  expect(m, 'e-posta outbox\'a yazılmalı').toBeTruthy();
  expect(Array.isArray(m.to) ? m.to : [m.to]).toEqual([to]);
  expect(m.replyTo).toBe(A.ownerEmail);
  expect(m.attachments).toHaveLength(1);
  const a = m.attachments![0];
  expect(a.filename).toMatch(/\.pdf$/);
  expect(a.contentType).toBe('application/pdf');
  expect(a.size).toBeGreaterThan(minSize); // entegratör mock PDF'i küçüktür
  expect(a.head).toBe('%PDF-');
  expect(m.html).toContain('https://www.solecost.com');
  expect(m.html).toContain('SoleCost');
};

test('müşteri ve tedarikçi ekstresi kayıtlı adrese PDF ekiyle gider', async () => {
  await prisma.invoice.create({ data: { companyId: A.companyId, customerId, invoiceNo: `EKS-${RUN}`, date: new Date(), total: 1180, subtotal: 1000, vatRate: 18, vatAmount: 180 } });
  let n = count();
  const r = await A.owner.post('/api/statement-mail', { data: { customerId } });
  expect(r.status(), await r.text()).toBe(200);
  expect((await r.json()).to).toBe(custMail);
  const m = lastMail(n);
  expectPdf(m, custMail);
  expect(m.subject).toContain('Hesap Ekstresi');
  expect(m.html).toContain(`Mail Müşteri ${RUN}`);
  expect(m.html).toContain('Bakiye');

  n = count();
  const s = await A.owner.post('/api/statement-mail', { data: { supplierId } });
  expect(s.status(), await s.text()).toBe(200);
  expectPdf(lastMail(n), suppMail);
});

test('e-Belgesiz fatura SoleCost PDF\'iyle, e-Arşiv faturası entegratör PDF\'iyle gider', async () => {
  const inv = await prisma.invoice.create({ data: { companyId: A.companyId, customerId, invoiceNo: `FTR-${RUN}`, date: new Date(), total: 590, subtotal: 500, vatRate: 18, vatAmount: 90 } });
  let n = count();
  const r = await A.owner.post(`/api/invoices/${inv.id}/mail`);
  expect(r.status(), await r.text()).toBe(200);
  let m = lastMail(n);
  expectPdf(m, custMail);
  expect(m.subject).toContain(`FTR-${RUN}`);

  const ea = await prisma.invoice.create({ data: { companyId: A.companyId, customerId, invoiceNo: `EA-${RUN}`, date: new Date(), total: 118, subtotal: 100, vatRate: 18, vatAmount: 18 } });
  await prisma.eDocument.create({ data: { companyId: A.companyId, kind: 'EARSIV', profile: 'EARSIVFATURA', invoiceId: ea.id, uuid: `ea-${RUN}`, documentNo: `ARS${RUN}`.slice(0, 16), status: 'SENT' } });
  n = count();
  const e = await A.owner.post(`/api/invoices/${ea.id}/mail`);
  expect(e.status(), await e.text()).toBe(200);
  m = lastMail(n);
  expectPdf(m, custMail, 0);
  expect(m.subject).toContain('e-Arşiv');
});

test('e-İrsaliye entegratör PDF\'iyle gider; e-İrsaliyesiz sevk fişi gönderilemez', async () => {
  const d = await prisma.dispatch.create({ data: { companyId: A.companyId, customerId, no: `SVK-${RUN}`, date: new Date(), lines: [] } as any });
  const plain = await A.owner.post(`/api/dispatches/${d.id}/mail`);
  expect(plain.status()).toBe(400);
  expect((await plain.json()).error).toContain('e-İrsaliye');

  await prisma.eDocument.create({ data: { companyId: A.companyId, kind: 'EIRSALIYE', profile: 'TEMELIRSALIYE', dispatchId: d.id, uuid: `ei-${RUN}`, documentNo: `IRS${RUN}`.slice(0, 16), status: 'SENT' } });
  const n = count();
  const r = await A.owner.post(`/api/dispatches/${d.id}/mail`);
  expect(r.status(), await r.text()).toBe(200);
  const m = lastMail(n);
  expectPdf(m, custMail, 0);
  expect(m.subject).toContain('e-İrsaliye');
});

test('adresi olmayan cari 400; başka firmanın kaydı 404; salt okuma 403; oturumsuz 401', async () => {
  const n = count();
  const nm = await A.owner.post('/api/statement-mail', { data: { customerId: noMailCustomerId } });
  expect(nm.status()).toBe(400);
  expect((await nm.json()).error).toContain('e-posta adresi kayıtlı değil');

  const inv = await prisma.invoice.findFirstOrThrow({ where: { companyId: A.companyId, invoiceNo: `FTR-${RUN}` } });
  expect((await B.owner.post('/api/statement-mail', { data: { customerId } })).status()).toBe(404);
  expect((await B.owner.post(`/api/invoices/${inv.id}/mail`)).status()).toBe(404);
  const d = await prisma.dispatch.findFirstOrThrow({ where: { companyId: A.companyId, no: `SVK-${RUN}` } });
  expect((await B.owner.post(`/api/dispatches/${d.id}/mail`)).status()).toBe(404);

  const viewer = await loggedIn(await createUser(A.companyId, `mail-viewer-${RUN}`, 'VIEWER'));
  expect((await viewer.post(`/api/invoices/${inv.id}/mail`)).status()).toBe(403);
  await viewer.dispose();
  const anon = await newClient();
  expect((await anon.post('/api/statement-mail', { data: { customerId } })).status()).toBe(401);
  await anon.dispose();
  expect(after(n).filter(m => m.kind === 'mail')).toHaveLength(0);
});

test('firma başına gönderim sınırı aşılınca 429', async () => {
  const C = await createCompany('mail-c');
  const cid = (await prisma.customer.create({ data: { companyId: C.companyId, name: `Sınır Müşteri ${RUN}`, email: `sinir-${RUN}@example.test` } })).id;
  // Sınır sayacını doldur (gerçek gönderimle aynı anahtar)
  await prisma.loginAttempt.createMany({ data: Array.from({ length: 20 }, () => ({ key: `docmail:${C.companyId}` })) as any });
  const r = await C.owner.post('/api/statement-mail', { data: { customerId: cid } });
  expect(r.status()).toBe(429);
  await prisma.loginAttempt.deleteMany({ where: { key: `docmail:${C.companyId}` } });
});
