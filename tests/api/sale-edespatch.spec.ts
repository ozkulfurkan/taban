import { test, expect, APIRequestContext } from '@playwright/test';
import { prisma, RUN, createCompany, createUser, loggedIn, cleanup } from '../security/helpers';

// G-37: satış ekranından e-İrsaliye → e-Fatura; irsaliyesiz e-Fatura notu; eksik bilgilerin yerinde kaydı; Test Modu koruması.
// Sahte entegratör (EINVOICE_MOCK=1). Tüm firma, müşteri, şoför ve VKN/TCKN bilgileri sahtedir.
test.describe.configure({ mode: 'serial' });
let A: { companyId: string; owner: APIRequestContext };
let B: { companyId: string; owner: APIRequestContext };
let editor: APIRequestContext;
let product: string;
const T = { vehiclePlate: '34 TST 37', driverName: 'Deneme Şoför', driverTckn: '10000000146', carrier: 'Kendi aracımız' };
const full = { taxOffice: 'Örnek VD', address: 'Örnek Cd. 5', city: 'Ankara', district: 'Çankaya' };

test.beforeAll(async () => {
  A = await createCompany('sed');
  B = await createCompany('sed-b');
  const s = await A.owner.put('/api/settings/einvoice', {
    data: { integrator: { password: `p-${RUN}`, corporateCode: 'TSTFIRMA37', seriesFatura: 'SEF', seriesArsiv: 'SEA', seriesIrsaliye: 'SEI' } },
  });
  expect(s.status(), await s.text()).toBe(200);
  // Firma bilgileri: vergi dairesi, il ve ilçe eksik bırakılır (pencerede girilir)
  await prisma.company.update({ where: { id: A.companyId }, data: { taxId: '1111111110', address: 'Deneme Sk. 1', taxOffice: null, city: null, district: null } });
  product = (await prisma.product.create({ data: { companyId: A.companyId, name: `SED Taban ${RUN}`, code: 'SED-1', unitPrice: 50, currency: 'TRY', unit: 'çift', stock: 1000 } })).id;
  editor = await loggedIn(await createUser(A.companyId, 'sed-ed', 'EDITOR', ['faturalar']));
});
test.afterAll(async () => { await editor.dispose(); await cleanup(); });

async function customer(taxId: string, extra: Record<string, unknown> = full) {
  return (await prisma.customer.create({ data: { companyId: A.companyId, name: `SED Müşteri ${RUN} ${Math.random().toString(36).slice(2, 6)}`, currency: 'TRY', taxId, ...extra } })).id;
}
async function sale(customerId: string, isReturn = false) {
  const r = await A.owner.post('/api/invoices', { data: { customerId, vatRate: 20, isReturn, items: [{ productId: product, description: 'SED Taban', quantity: 12, unitPrice: 50 }] } });
  expect(r.ok(), await r.text()).toBeTruthy();
  return (await r.json()).id as string;
}
const stock = async () => (await prisma.product.findUniqueOrThrow({ where: { id: product } })).stock;

test('satıştan e-İrsaliye: eksik firma bilgisi pencerede girilir; fiş açılır, stok ikinci kez düşmez; ardından e-Fatura irsaliyeye bağlanır', async () => {
  const inv = await sale(await customer('2222222370'));
  const before = await stock();

  // Özet: firma eksikleri listelenir
  const g = await (await A.owner.get(`/api/invoices/${inv}/edespatch`)).json();
  expect(g).toMatchObject({ configured: true, canSend: true, dispatch: null, isReturn: false });
  expect(g.missing.map((m: any) => m.key).sort()).toEqual(['company.city', 'company.district', 'company.taxOffice']);
  expect(g.lines[0]).toMatchObject({ quantity: 12 });

  // Eksik bilgiyle gönderim fiş açmadan 422 döner (taşıma bilgisi eksikleri de listelenir)
  const miss = await A.owner.post(`/api/invoices/${inv}/edespatch`, { data: { transport: { vehiclePlate: 'xx' } } });
  expect(miss.status()).toBe(422);
  const keys = (await miss.json()).missing.map((m: any) => m.key);
  expect(keys).toEqual(expect.arrayContaining(['company.taxOffice', 'dispatch.vehiclePlate', 'dispatch.driverName', 'dispatch.driverTckn']));
  expect(await prisma.dispatch.count({ where: { invoiceId: inv } })).toBe(0);

  // Bozuk VKN 400
  const bad = await A.owner.post(`/api/invoices/${inv}/edespatch`, { data: { transport: T, company: { taxId: '12' } } });
  expect(bad.status()).toBe(400);

  // Eksikler pencereden girilir → gönderilir
  const ok = await A.owner.post(`/api/invoices/${inv}/edespatch`, { data: { transport: T, company: { taxOffice: 'Deneme VD', city: 'İstanbul', district: 'Güngören' } } });
  expect(ok.status(), await ok.text()).toBe(200);
  const doc = await ok.json();
  expect(doc).toMatchObject({ status: 'SENT', kind: 'EIRSALIYE' });
  expect(doc.documentNo).toMatch(/^SEI\d{13}$/);
  expect(await prisma.company.findUniqueOrThrow({ where: { id: A.companyId }, select: { city: true, district: true, taxOffice: true } })).toEqual({ city: 'İstanbul', district: 'Güngören', taxOffice: 'Deneme VD' });
  const d = await prisma.dispatch.findFirstOrThrow({ where: { invoiceId: inv } });
  expect(d).toMatchObject({ fromInvoice: true, status: 'POSTED', vehiclePlate: '34 TST 37', driverTckn: '10000000146' });
  expect((d.lines as any[])[0]).toMatchObject({ qty: 12, productId: product, code: 'SED-1' });
  expect(await stock()).toBe(before);
  expect((await prisma.invoice.findUniqueOrThrow({ where: { id: inv } })).irsaliyeNo).toBe(doc.documentNo);

  // İkinci kez 409; satış ve fiş değiştirilemez / silinemez
  expect((await A.owner.post(`/api/invoices/${inv}/edespatch`, { data: { transport: T } })).status()).toBe(409);
  const del = await A.owner.delete(`/api/invoices/${inv}`);
  expect(del.status()).toBe(409);
  expect((await del.json()).code).toBe('EDESPATCH_LOCKED');
  expect((await A.owner.put(`/api/dispatches/${d.id}`, { data: { customerId: d.customerId, lines: [] } })).status()).toBe(409);

  // e-Fatura önizlemesi irsaliyeyi bilir; gönderilen faturada irsaliye referansı vardır
  const pv = await (await A.owner.get(`/api/invoices/${inv}/einvoice`)).json();
  expect(pv).toMatchObject({ irsaliyeNo: doc.documentNo, warnNoDespatch: true, testMode: false });
  const ef = await A.owner.post(`/api/invoices/${inv}/einvoice`, { data: {} });
  expect(ef.status(), await ef.text()).toBe(200);
  const efDoc = await ef.json();
  expect(efDoc.kind).toBe('EFATURA');
  const xml = await (await A.owner.get(`/api/einvoice/${efDoc.id}/xml`)).text();
  expect(xml).toContain('DespatchDocumentReference');
  expect(xml).toContain(doc.documentNo);
  expect(xml).not.toContain('İrsaliye yerine geçer');
});

test('irsaliyesiz satış: "İrsaliye yerine geçer" notuyla gönderilir; iade ve başka firma engellenir; yetki', async () => {
  const inv = await sale(await customer('2222222371'));
  const pv = await (await A.owner.get(`/api/invoices/${inv}/einvoice`)).json();
  expect(pv).toMatchObject({ irsaliyeNo: null, warnNoDespatch: true });
  const ea = await (await A.owner.post(`/api/invoices/${inv}/einvoice`, { data: { despatchNote: 'REPLACES' } })).json();
  expect(ea.kind).toBe('EARSIV');
  expect(await (await A.owner.get(`/api/einvoice/${ea.id}/xml`)).text()).toContain('İrsaliye yerine geçer.');

  // İade faturasına e-İrsaliye kesilmez
  const ret = await sale(await customer('2222222372'), true);
  expect((await A.owner.post(`/api/invoices/${ret}/edespatch`, { data: { transport: T } })).status()).toBe(400);
  // Başka firmanın satışı
  expect((await B.owner.get(`/api/invoices/${inv}/edespatch`)).status()).toBe(404);
  expect((await B.owner.post(`/api/invoices/${inv}/edespatch`, { data: { transport: T } })).status()).toBe(404);
  // Yönetici olmayan kullanıcı gönderemez ve eksik bilgi kaydedemez
  const other = await sale(await customer('2222222374'));
  expect((await editor.post(`/api/invoices/${other}/edespatch`, { data: { transport: T } })).status()).toBe(403);
  expect((await editor.patch('/api/einvoice/missing', { data: { invoiceId: other, customer: { city: 'X' } } })).status()).toBe(403);
});

test('eksik müşteri bilgisi yerinde kaydedilir; sevk fişinden açılmış satışta irsaliye fişten gönderilir', async () => {
  const custId = await customer('2222222376', { taxOffice: null, address: null, city: null, district: null });
  const inv = await sale(custId);
  const pv = await (await A.owner.get(`/api/invoices/${inv}/einvoice`)).json();
  expect(pv.missing.map((m: any) => m.key)).toEqual(expect.arrayContaining(['customer.address', 'customer.city', 'customer.district', 'customer.taxOffice']));
  expect((await A.owner.patch('/api/einvoice/missing', { data: { invoiceId: inv, customer: { taxId: '123' } } })).status()).toBe(400);
  const r = await A.owner.patch('/api/einvoice/missing', { data: { invoiceId: inv, customer: { ...full, address: '  Yeni   Adres 7 ' } } });
  expect(r.status(), await r.text()).toBe(200);
  expect(await prisma.customer.findUniqueOrThrow({ where: { id: custId }, select: { address: true, city: true } })).toEqual({ address: 'Yeni Adres 7', city: 'Ankara' });
  expect((await (await A.owner.get(`/api/invoices/${inv}/einvoice`)).json()).missing).toEqual([]);
  // Başka firmanın satışı üzerinden müşteri değiştirilemez
  expect((await B.owner.patch('/api/einvoice/missing', { data: { invoiceId: inv, customer: { city: 'X' } } })).status()).toBe(404);

  // Sevk fişinden açılmış satış: e-İrsaliye o fişten
  const disp = await A.owner.post('/api/dispatches', { data: { customerId: custId, vatRate: 20, post: true, ...T, lines: [{ productId: product, name: 'SED Taban', qty: 5, unitPrice: 50 }] } });
  expect(disp.status(), await disp.text()).toBe(201);
  const dj = await disp.json();
  const fromDispatch = dj.invoice?.id ?? (await prisma.dispatch.findUniqueOrThrow({ where: { id: dj.id } })).invoiceId;
  const c = await A.owner.post(`/api/invoices/${fromDispatch}/edespatch`, { data: { transport: T } });
  expect(c.status()).toBe(409);
  expect((await c.json()).code).toBe('HAS_DISPATCH');
});

test('gönderilmemiş (hata almış) satış irsaliyesi düzeltilip yeniden denenir; satış silinince fiş de silinir', async () => {
  const custId = await customer('9999999990');
  const inv = await sale(custId);
  const fail = await A.owner.post(`/api/invoices/${inv}/edespatch`, { data: { transport: T } });
  expect(fail.status()).toBe(502);
  expect((await fail.json()).status).toBe('ERROR');
  const d = await prisma.dispatch.findFirstOrThrow({ where: { invoiceId: inv }, include: { edocument: true } });
  expect(d.edocument?.status).toBe('ERROR');
  // Aynı fiş yeni taşıma bilgisiyle yeniden kullanılır
  await prisma.customer.update({ where: { id: custId }, data: { taxId: '2222222378' } });
  const ok = await A.owner.post(`/api/invoices/${inv}/edespatch`, { data: { transport: { ...T, vehiclePlate: '06 ABC 123' } } });
  expect(ok.status(), await ok.text()).toBe(200);
  expect(await prisma.dispatch.count({ where: { invoiceId: inv } })).toBe(1);
  expect((await prisma.dispatch.findUniqueOrThrow({ where: { id: d.id } })).vehiclePlate).toBe('06 ABC 123');

  // Hata almış irsaliyeli satış silinebilir; fiş de silinir, e-İrsaliye kaydı geçmişte kalır
  const inv2 = await sale(await customer('9999999990'));
  await A.owner.post(`/api/invoices/${inv2}/edespatch`, { data: { transport: T } });
  const d2 = await prisma.dispatch.findFirstOrThrow({ where: { invoiceId: inv2 }, include: { edocument: true } });
  expect((await A.owner.delete(`/api/invoices/${inv2}`)).status()).toBe(200);
  expect(await prisma.dispatch.count({ where: { id: d2.id } })).toBe(0);
  expect(await prisma.eDocument.count({ where: { id: d2.edocument!.id } })).toBe(1);

  // Gönderilmiş satış irsaliyesinin fişi GİB onayıyla silinince satış kalır, irsaliye no kalkar
  const dSent = await prisma.dispatch.findUniqueOrThrow({ where: { id: d.id } });
  expect((await A.owner.delete(`/api/dispatches/${dSent.id}?gibDeleted=1`)).status()).toBe(200);
  expect(await prisma.invoice.findUniqueOrThrow({ where: { id: inv }, select: { irsaliyeNo: true } })).toEqual({ irsaliyeNo: null });
});

test('Test Modu açıkken e-Fatura gönderilmez, e-İrsaliye gönderilir; uyarı ayarı kapatılabilir', async () => {
  await prisma.eInvoiceSettings.update({ where: { companyId: A.companyId }, data: { testMode: true } });
  const inv = await sale(await customer('2222222380'));
  const ef = await A.owner.post(`/api/invoices/${inv}/einvoice`, { data: {} });
  expect(ef.status()).toBe(400);
  expect((await ef.json()).error).toContain('Test Modu');
  expect(await prisma.eDocument.count({ where: { invoiceId: inv } })).toBe(0);
  expect((await (await A.owner.get(`/api/invoices/${inv}/einvoice`)).json()).testMode).toBe(true);
  const ed = await A.owner.post(`/api/invoices/${inv}/edespatch`, { data: { transport: T } });
  expect(ed.status(), await ed.text()).toBe(200);
  await prisma.eInvoiceSettings.update({ where: { companyId: A.companyId }, data: { testMode: false, warnNoDespatch: false } });
  expect((await (await A.owner.get(`/api/invoices/${inv}/einvoice`)).json()).warnNoDespatch).toBe(false);
});
