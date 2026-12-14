import { test, expect, APIRequestContext } from '@playwright/test';
import { prisma, RUN, createCompany, createUser, loggedIn, cleanup } from '../security/helpers';

// Belge numarası (G-36): sıradaki numara entegratördeki son numaradan devam eder.
// Sahte entegratör (EINVOICE_MOCK=1): 'D0' ile başlayan serilerde portalda 139 belge kesilmiş sayılır; 'ERR' serisinde sorgu hata verir.
// Tüm firma, müşteri, şoför ve VKN/TCKN bilgileri sahtedir.
test.describe.configure({ mode: 'serial' });
let A: { companyId: string; owner: APIRequestContext };
let editor: APIRequestContext;
let product: string;
const YEAR = new Date(Date.now() + 3 * 3600_000).getUTCFullYear();
const no = (series: string, seq: number) => `${series}${YEAR}${String(seq).padStart(9, '0')}`;
const DRIVER = { driverName: 'Deneme Şoför', driverTckn: '10000000146', vehiclePlate: '34 TST 001' };
const full = { taxOffice: 'Örnek VD', address: 'Örnek Cd. 5', city: 'Ankara', district: 'Çankaya', postalCode: '06420' };

test.beforeAll(async () => {
  A = await createCompany('enum');
  const s = await A.owner.put('/api/settings/einvoice', {
    data: { integrator: { password: `p-${RUN}`, corporateCode: 'TSTFIRMA09', seriesFatura: 'D02', seriesArsiv: 'D03', seriesIrsaliye: 'D01' } },
  });
  expect(s.status(), await s.text()).toBe(200);
  await prisma.company.update({
    where: { id: A.companyId },
    data: { taxId: '1111111110', address: 'Deneme Sk. 1', taxOffice: 'Deneme VD', city: 'İstanbul', district: 'Güngören' },
  });
  product = (await prisma.product.create({ data: { companyId: A.companyId, name: `EN Taban ${RUN}`, code: 'EN-1', unitPrice: 50, currency: 'TRY', unit: 'çift', stock: 1000 } })).id;
  editor = await loggedIn(await createUser(A.companyId, 'enum-ed', 'EDITOR', ['sevkiyat']));
});
test.afterAll(async () => { await editor.dispose(); await cleanup(); });

async function customer(taxId: string) {
  return (await prisma.customer.create({ data: { companyId: A.companyId, name: `EN Müşteri ${RUN} ${Math.random().toString(36).slice(2, 6)}`, currency: 'TRY', taxId, ...full } })).id;
}
async function dispatch(customerId: string) {
  const r = await A.owner.post('/api/dispatches', { data: { customerId, vatRate: 20, ...DRIVER, lines: [{ productId: product, name: 'EN Taban', qty: 12, unitPrice: 50 }] } });
  expect(r.status(), await r.text()).toBe(201);
  return (await r.json()).id as string;
}
async function sale(customerId: string) {
  const r = await A.owner.post('/api/invoices', { data: { customerId, vatRate: 20, items: [{ description: 'EN Taban', quantity: 10, unitPrice: 12.5 }] } });
  expect(r.ok(), await r.text()).toBeTruthy();
  return (await r.json()).id as string;
}

test('e-İrsaliye: portalda son 139 → ilk irsaliye 140; hata almış eski numaralı kayıt yeniden denenince yeni numara alır', async () => {
  const first = await (await A.owner.post(`/api/dispatches/${await dispatch(await customer('2222222220'))}/edespatch`)).json();
  expect(first.documentNo).toBe(no('D01', 140));

  // Eski sürümde 1'den başlayıp hata almış kayıt (portalda 001 zaten kullanılmış)
  const custId = await customer('9999999990');
  const d = await dispatch(custId);
  const failed = await A.owner.post(`/api/dispatches/${d}/edespatch`);
  expect((await failed.json()).status).toBe('ERROR');
  const doc = await prisma.eDocument.findFirstOrThrow({ where: { dispatchId: d } });
  await prisma.eDocument.update({ where: { id: doc.id }, data: { documentNo: no('D01', 1) } });
  await prisma.customer.update({ where: { id: custId }, data: { taxId: '2222222240' } });
  const retry = await A.owner.post(`/api/dispatches/${d}/edespatch`);
  expect(retry.status(), await retry.text()).toBe(200);
  const again = await prisma.eDocument.findUniqueOrThrow({ where: { id: doc.id } });
  expect(again).toMatchObject({ status: 'SENT', documentNo: no('D01', 141) });
});

test('e-Fatura ve e-Arşiv de entegratördeki son numaradan devam eder', async () => {
  const ef = await (await A.owner.post(`/api/invoices/${await sale(await customer('2222222250'))}/einvoice`, { data: {} })).json();
  expect(ef).toMatchObject({ kind: 'EFATURA', documentNo: no('D02', 140) });
  const ea = await (await A.owner.post(`/api/invoices/${await sale(await customer('2222222251'))}/einvoice`, { data: {} })).json();
  expect(ea).toMatchObject({ kind: 'EARSIV', documentNo: no('D03', 140) });
});

test('ayarlar: son ve sıradaki numaralar; elle girilen son numara; yetki ve doğrulama', async () => {
  const r = await A.owner.get('/api/settings/einvoice/numbers');
  expect(r.status()).toBe(200);
  const rows = (await r.json()).rows as any[];
  const irs = rows.find(x => x.kind === 'EIRSALIYE');
  expect(irs).toMatchObject({ label: 'e-İrsaliye', remote: no('D01', 139), local: no('D01', 141), next: no('D01', 142), remoteError: null });

  // Elle 200 → sıradaki 201 (tam numara ya da yalnız sıra)
  expect((await A.owner.put('/api/settings/einvoice/numbers', { data: { kind: 'EIRSALIYE', last: no('D01', 200) } })).status()).toBe(200);
  let row = ((await (await A.owner.get('/api/settings/einvoice/numbers')).json()).rows as any[]).find(x => x.kind === 'EIRSALIYE');
  expect(row).toMatchObject({ manual: no('D01', 200), next: no('D01', 201) });
  const next = await (await A.owner.post(`/api/dispatches/${await dispatch(await customer('2222222260'))}/edespatch`)).json();
  expect(next.documentNo).toBe(no('D01', 201));

  // Bu sistemde kullanılandan küçük, başka seri ya da bozuk değer 400; boş bırakmak elle gireni kaldırır
  for (const last of ['150', no('D02', 300), 'abc', no('D01', 0)]) {
    const bad = await A.owner.put('/api/settings/einvoice/numbers', { data: { kind: 'EIRSALIYE', last } });
    expect(bad.status(), last).toBe(400);
  }
  expect((await A.owner.put('/api/settings/einvoice/numbers', { data: { kind: 'EIRSALIYE', last: '' } })).status()).toBe(200);
  row = ((await (await A.owner.get('/api/settings/einvoice/numbers')).json()).rows as any[]).find(x => x.kind === 'EIRSALIYE');
  expect(row.manual).toBeNull();
  expect((await A.owner.put('/api/settings/einvoice/numbers', { data: { kind: 'XX', last: '5' } })).status()).toBe(400);

  // Yalnız yönetici
  expect((await editor.get('/api/settings/einvoice/numbers')).status()).toBe(403);
  expect((await editor.put('/api/settings/einvoice/numbers', { data: { kind: 'EFATURA', last: '5' } })).status()).toBe(403);
});

test('entegratöre ulaşılamazsa gönderim engellenmez; elle girilen son numaradan devam eder', async () => {
  await prisma.eInvoiceSettings.update({ where: { companyId: A.companyId }, data: { seriesIrsaliye: 'ERR' } });
  const rows = (await (await A.owner.get('/api/settings/einvoice/numbers')).json()).rows as any[];
  expect(rows.find(x => x.kind === 'EIRSALIYE').remoteError).toContain('deneme hatası');
  expect((await A.owner.put('/api/settings/einvoice/numbers', { data: { kind: 'EIRSALIYE', last: '57' } })).status()).toBe(200);
  const doc = await (await A.owner.post(`/api/dispatches/${await dispatch(await customer('2222222270'))}/edespatch`)).json();
  expect(doc).toMatchObject({ status: 'SENT', documentNo: no('ERR', 58) });
});
