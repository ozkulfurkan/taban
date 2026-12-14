import { test, expect, APIRequestContext } from '@playwright/test';
import { prisma, RUN, createCompany, createUser, loggedIn, cleanup } from '../security/helpers';

// Sevk fişinden e-İrsaliye (sahte entegratör, EINVOICE_MOCK=1: 9999999990 VKN'li alıcıda gönderim hata verir).
// Tüm firma, müşteri, şoför ve VKN/TCKN bilgileri sahtedir.
let A: { companyId: string; owner: APIRequestContext };
let B: { companyId: string; owner: APIRequestContext };
let editor: APIRequestContext;
let product: string;

const DRIVER = { driverName: 'Deneme Şoför', driverTckn: '10000000146', vehiclePlate: '34 TST 001' };

test.beforeAll(async () => {
  A = await createCompany('edsp');
  B = await createCompany('edsp-b');
  const s = await A.owner.put('/api/settings/einvoice', { data: { integrator: { password: `p-${RUN}`, corporateCode: 'TSTFIRMA04', seriesIrsaliye: 'TIR' } } });
  expect(s.status(), await s.text()).toBe(200);
  await prisma.company.update({
    where: { id: A.companyId },
    data: { taxId: '1111111110', address: 'Deneme Sk. 1', taxOffice: 'Deneme VD', city: 'İstanbul', district: 'Güngören' },
  });
  product = (await prisma.product.create({ data: { companyId: A.companyId, name: `ED Taban ${RUN}`, code: 'ED-1', unitPrice: 50, currency: 'TRY', unit: 'çift', stock: 1000 } })).id;
  editor = await loggedIn(await createUser(A.companyId, 'edsp-ed', 'EDITOR', ['sevkiyat']));
});
test.afterAll(async () => { await editor.dispose(); await cleanup(); });

const full = { taxOffice: 'Örnek VD', address: 'Örnek Cd. 5', city: 'Ankara', district: 'Çankaya', postalCode: '06420' };
async function customer(taxId: string | null, extra: Record<string, unknown> = full) {
  return (await prisma.customer.create({ data: { companyId: A.companyId, name: `ED Müşteri ${RUN} ${Math.random().toString(36).slice(2, 6)}`, currency: 'TRY', taxId, ...extra } })).id;
}
async function dispatch(customerId: string, extra: Record<string, unknown> = DRIVER, post = false) {
  const r = await A.owner.post('/api/dispatches', {
    data: { customerId, vatRate: 20, post, ...extra, lines: [{ productId: product, name: 'ED Taban', qty: 24, unitPrice: 50 }] },
  });
  expect(r.status(), await r.text()).toBe(201);
  return (await r.json()).id as string;
}
const send = (id: string, who = A.owner) => who.post(`/api/dispatches/${id}/edespatch`);

test('gönder: numara seri+yıl+sıra, SENT; ikinci gönderim 409; fiş detayı belgeyi taşır', async () => {
  const d = await dispatch(await customer('2222222220'));
  const pre = await (await A.owner.get(`/api/dispatches/${d}/edespatch`)).json();
  expect(pre).toMatchObject({ configured: true, missing: [], canSend: true, edocument: null });

  const r = await send(d);
  expect(r.status(), await r.text()).toBe(200);
  const doc = await r.json();
  expect(doc).toMatchObject({ kind: 'EIRSALIYE', profile: 'TEMELIRSALIYE', status: 'SENT', attempts: 1, dispatchId: d });
  expect(doc.documentNo).toMatch(/^TIR\d{4}\d{9}$/);
  expect((await send(d)).status()).toBe(409);

  const detail = await (await A.owner.get(`/api/dispatches/${d}`)).json();
  expect(detail.edocument).toMatchObject({ documentNo: doc.documentNo, status: 'SENT' });

  // Durum, PDF ve UBL ortak e-belge uçlarından
  const st = await (await A.owner.post(`/api/einvoice/${doc.id}/refresh`)).json();
  expect(st).toMatchObject({ status: 'SENT', providerCode: '54' });
  const pdf = await A.owner.get(`/api/einvoice/${doc.id}/pdf`);
  expect(pdf.headers()['content-type']).toBe('application/pdf');
  const xml = await (await A.owner.get(`/api/einvoice/${doc.id}/xml`)).text();
  expect(xml).toContain('<cbc:ProfileID>TEMELIRSALIYE</cbc:ProfileID>');
  expect(xml).toContain('<cbc:LicensePlateID schemeID="PLAKA">34TST001</cbc:LicensePlateID>');
  expect(xml).toContain('<cbc:DeliveredQuantity unitCode="PR">24</cbc:DeliveredQuantity>');
  expect(xml).toContain('<cbc:CityName>Ankara</cbc:CityName><cbc:PostalZone>06420</cbc:PostalZone>');
  expect(xml).not.toMatch(/PriceAmount|LineExtensionAmount/);

  // Sıradaki numara bir fazlası
  const doc2 = await (await send(await dispatch(await customer('2222222221')))).json();
  expect(Number(doc2.documentNo.slice(-9))).toBe(Number(doc.documentNo.slice(-9)) + 1);
});

test('eksik bilgi 422 (plaka, şoför, müşteri adresi); belge kaydı açılmaz', async () => {
  const d = await dispatch(await customer('2222222230', { address: null, city: null, district: null }), { vehiclePlate: null, driverName: null });
  const r = await send(d);
  expect(r.status()).toBe(422);
  const keys = (await r.json()).missing.map((m: any) => m.key);
  expect(keys).toEqual(expect.arrayContaining(['customer.address', 'customer.city', 'customer.district', 'dispatch.vehiclePlate', 'dispatch.driverName', 'dispatch.driverTckn']));
  // Posta kodu (GİB şematronu: teslimat adresinde zorunlu); il kayıtlıysa önerilir
  const noPostal = await dispatch(await customer('2222222231', { ...full, postalCode: null }));
  const np = await (await send(noPostal)).json();
  expect(np.missing).toEqual([expect.objectContaining({ key: 'customer.postalCode', suggest: '06000' })]);
  const noTax = await dispatch(await customer(null));
  expect((await (await send(noTax)).json()).missing.map((m: any) => m.key)).toContain('customer.taxId');
  expect(await prisma.eDocument.count({ where: { dispatchId: { in: [d, noTax, noPostal] } } })).toBe(0);
});

test('hata: ERROR kaydı kilitlemez, düzeltip aynı UUID ve numarayla yeniden gönderilir', async () => {
  const c = await customer('9999999990');
  const d = await dispatch(c);
  const r = await send(d);
  expect(r.status()).toBe(502);
  const e = await r.json();
  expect(e).toMatchObject({ status: 'ERROR', providerCode: 'MOCK_FAIL' });
  // Hatalı fiş düzenlenebilir
  const put = await A.owner.put(`/api/dispatches/${d}`, { data: { customerId: c, vatRate: 20, ...DRIVER, notes: 'düzeltildi', lines: [{ productId: product, name: 'ED Taban', qty: 20, unitPrice: 50 }] } });
  expect(put.status(), await put.text()).toBe(200);
  await prisma.customer.update({ where: { id: c }, data: { taxId: '2222222240' } });
  const ok = await (await send(d)).json();
  expect(ok).toMatchObject({ id: e.id, uuid: e.uuid, documentNo: e.documentNo, status: 'SENT', attempts: 2 });
});

test('kilit: gönderilmiş fiş düzenlenemez; silme yalnız GİB onayıyla ve yöneticiyle; kayıt PORTAL_DELETED kalır', async () => {
  const c = await customer('2222222250');
  const d = await dispatch(c);
  const doc = await (await send(d)).json();
  const put = await A.owner.put(`/api/dispatches/${d}`, { data: { customerId: c, vatRate: 20, ...DRIVER, lines: [{ productId: product, name: 'x', qty: 1, unitPrice: 1 }] } });
  expect(put.status()).toBe(409);
  expect((await put.json()).code).toBe('EDESPATCH_LOCKED');
  const del = await A.owner.delete(`/api/dispatches/${d}`);
  expect(del.status()).toBe(409);
  expect((await del.json()).code).toBe('EDESPATCH_LOCKED');
  expect((await editor.delete(`/api/dispatches/${d}?gibDeleted=1`)).status()).toBe(403);
  expect((await A.owner.delete(`/api/dispatches/${d}?gibDeleted=1`)).status()).toBe(200);
  expect(await prisma.dispatch.count({ where: { id: d } })).toBe(0);
  expect(await prisma.eDocument.findUniqueOrThrow({ where: { id: doc.id } })).toMatchObject({ status: 'PORTAL_DELETED', dispatchId: null });

  // Hata almış belgeli fiş normal silinir (belge kaydı geçmişte kalır)
  const bad = await dispatch(await customer('9999999990'));
  const err = await (await send(bad)).json();
  expect((await A.owner.delete(`/api/dispatches/${bad}`)).status()).toBe(200);
  expect(await prisma.eDocument.findUniqueOrThrow({ where: { id: err.id } })).toMatchObject({ status: 'ERROR', dispatchId: null });
});

test('satışa bağ: önce e-İrsaliye sonra cariye işle → satışın irsaliye no\'su e-İrsaliye no; sonra gönderilirse güncellenir', async () => {
  const c = await customer('2222222260');
  const d1 = await dispatch(c);
  const doc1 = await (await send(d1)).json();
  const post = await A.owner.post(`/api/dispatches/${d1}/post`, { data: {} });
  expect(post.status(), await post.text()).toBe(200);
  const inv1 = await prisma.invoice.findUniqueOrThrow({ where: { id: (await post.json()).invoice.id } });
  expect(inv1.irsaliyeNo).toBe(doc1.documentNo);

  const d2 = await dispatch(c, DRIVER, true);
  const before = await prisma.dispatch.findUniqueOrThrow({ where: { id: d2 } });
  expect(before.invoiceId).toBeTruthy();
  const doc2 = await (await send(d2)).json();
  const inv2 = await prisma.invoice.findUniqueOrThrow({ where: { id: before.invoiceId! } });
  expect(inv2.irsaliyeNo).toBe(doc2.documentNo);
  expect(inv2.sevkTarihi).toBeTruthy();
});

test('yetki ve firma ayrımı: yönetici olmayan 403, başka firma 404, portal yok', async () => {
  const d = await dispatch(await customer('2222222270'));
  expect((await send(d, editor)).status()).toBe(403);
  expect((await editor.get(`/api/dispatches/${d}/edespatch`)).status()).toBe(200);
  expect((await send(d, B.owner)).status()).toBe(404);
  expect((await B.owner.get(`/api/dispatches/${d}/edespatch`)).status()).toBe(404);
  expect(await prisma.eDocument.count({ where: { dispatchId: d } })).toBe(0);
});

test('sipariş detayı: sevkiyatın sevk fişi e-İrsaliyesini taşır (mobil kart)', async () => {
  const cust = await customer('2222222220');
  const order = (await prisma.soleOrder.create({ data: {
    companyId: A.companyId, customerId: cust, productId: product, productCode: 'ED-1', unit: 'çift',
    orderNo: `ED-SO-${RUN}`, sizeDistribution: { '40': 12, '41': 12 }, totalQuantity: 24, status: 'IN_PRODUCTION',
  } })).id;
  const sh = await A.owner.put(`/api/orders/${order}`, { data: { shipment: { shipmentDate: new Date().toISOString(), mode: 'new', final: false, post: false, items: [{ index: 0, sizes: { '40': 12, '41': 12 } }] } } });
  expect(sh.status(), await sh.text()).toBe(200);
  const dispatchId = (await sh.json()).dispatch.dispatchId as string;
  expect(dispatchId).toBeTruthy();
  let o = await (await A.owner.get(`/api/orders/${order}`)).json();
  expect(o.shipments[0].dispatch.edocument).toBeNull();
  await prisma.dispatch.update({ where: { id: dispatchId }, data: DRIVER });
  const r = await send(dispatchId);
  expect(r.status(), await r.text()).toBe(200);
  o = await (await A.owner.get(`/api/orders/${order}`)).json();
  expect(o.shipments[0].dispatch.edocument).toMatchObject({ kind: 'EIRSALIYE', status: 'SENT' });
  expect(o.shipments[0].dispatch.edocument.documentNo).toMatch(/^TIR\d{13}$/);
  expect((await A.owner.get(`/api/einvoice/${o.shipments[0].dispatch.edocument.id}/pdf`)).headers()['content-type']).toContain('application/pdf');
});

test('pencereden gönderim: taşıma ve eksik müşteri bilgileri aynı istekte kaydedilip gönderilir', async () => {
  const c = await customer('2222222232', { ...full, postalCode: null, district: null });
  const d = await dispatch(c, { vehiclePlate: null, driverName: null, driverTckn: null });
  // Önizleme pencere için kalemleri, fiş bilgilerini ve kayıtlı plakaları da döndürür
  const pv = await (await A.owner.get(`/api/dispatches/${d}/edespatch`)).json();
  expect(pv.lines.length).toBeGreaterThan(0);
  expect(pv.dispatch).toMatchObject({ id: d, vehiclePlate: null });
  expect(Array.isArray(pv.plates)).toBe(true);
  // Hatalı plaka / TCKN: 400, fiş değişmez
  expect((await A.owner.post(`/api/dispatches/${d}/edespatch`, { data: { transport: { driverTckn: '12345678901' } } })).status()).toBe(400);
  expect((await A.owner.post(`/api/dispatches/${d}/edespatch`, { data: { transport: DRIVER, customer: { postalCode: '123' } } })).status()).toBe(400);
  // Gövdesiz istek eskisi gibi eksikleri bildirir
  expect((await send(d)).status()).toBe(422);
  // Hepsi birlikte: gönderilir
  const r = await A.owner.post(`/api/dispatches/${d}/edespatch`, { data: { transport: { ...DRIVER, carrier: 'Kendi aracımız' }, customer: { postalCode: '06420', district: 'Çankaya' } } });
  expect(r.status(), await r.text()).toBe(200);
  expect((await r.json()).status).toBe('SENT');
  expect(await prisma.dispatch.findUniqueOrThrow({ where: { id: d }, select: { vehiclePlate: true, driverName: true, carrier: true } }))
    .toEqual({ vehiclePlate: '34 TST 001', driverName: 'Deneme Şoför', carrier: 'Kendi aracımız' });
  expect(await prisma.customer.findUniqueOrThrow({ where: { id: c }, select: { postalCode: true, district: true } })).toEqual({ postalCode: '06420', district: 'Çankaya' });
  // Gönderilmiş fişin taşıma bilgisi pencereden değiştirilemez
  const again = await A.owner.post(`/api/dispatches/${d}/edespatch`, { data: { transport: { ...DRIVER, carrier: 'Başka' } } });
  expect(again.status()).toBe(409);
  expect((await prisma.dispatch.findUniqueOrThrow({ where: { id: d }, select: { carrier: true } })).carrier).toBe('Kendi aracımız');
  // Başka firma
  expect((await B.owner.post(`/api/dispatches/${d}/edespatch`, { data: { transport: DRIVER } })).status()).toBe(404);
});

test('taşıyıcı firma, dorse ve fatura bilgisi: doğrulanır, fişe yazılır, XML\'e girer; yeni plaka ve şoför listeye eklenir', async () => {
  const d = await dispatch(await customer('2222222234'), { vehiclePlate: null, driverName: null, driverTckn: null });
  const post = (transport: Record<string, unknown>) => A.owner.post(`/api/dispatches/${d}/edespatch`, { data: { transport } });
  const T = { driverName: 'Yeni Şoför', driverTckn: '10000000078', vehiclePlate: '06 YNI 42' };
  // Hatalar: vergi no biçimi, adresi eksik taşıyıcı, dorse plakası, tek başına fatura no
  for (const [bad, msg] of [
    [{ carrierTaxId: '123' }, /vergi no/],
    [{ carrier: 'Deneme Lojistik', carrierTaxId: '9876543210' }, /il ve ilçe/],
    [{ trailerPlate: 'XX' }, /Dorse/],
    [{ invoiceRefNo: 'FTR2026000000012' }, /birlikte/],
  ] as const) {
    const r = await post({ ...T, ...bad });
    expect(r.status()).toBe(400);
    expect((await r.json()).error).toMatch(msg);
  }
  const r = await post({
    ...T, carrier: 'Deneme Lojistik', carrierTaxId: '9876543210', carrierCity: 'İstanbul', carrierDistrict: 'Bağcılar',
    trailerPlate: '34 drs 99', invoiceRefNo: 'ftr2026000000012', invoiceRefDate: '2026-12-12',
  });
  expect(r.status(), await r.text()).toBe(200);
  const doc = await r.json();
  expect(await prisma.dispatch.findUniqueOrThrow({ where: { id: d }, select: { carrierTitle: true, trailerPlate: true, invoiceRefNo: true } }))
    .toEqual({ carrierTitle: 'Deneme Lojistik', trailerPlate: '34DRS99', invoiceRefNo: 'FTR2026000000012' });
  const xml = await (await A.owner.get(`/api/einvoice/${doc.id}/xml`)).text();
  expect(xml).toContain('<cac:CarrierParty><cac:PartyIdentification><cbc:ID schemeID="VKN">9876543210</cbc:ID>');
  expect(xml).toContain('<cbc:ID schemeID="DORSEPLAKA">34DRS99</cbc:ID>');
  expect(xml).toContain('<cac:AdditionalDocumentReference><cbc:ID>FTR2026000000012</cbc:ID><cbc:IssueDate>2026-12-12</cbc:IssueDate>');
  // Yeni plaka ve şoför kayıtlı listelere eklendi; sonraki pencerede seçilir
  const s = await prisma.eInvoiceSettings.findUniqueOrThrow({ where: { companyId: A.companyId }, select: { vehiclePlates: true, drivers: true } });
  expect(s.vehiclePlates).toContain('06YNI42');
  expect(s.drivers).toEqual(expect.arrayContaining([{ name: 'YENİ ŞOFÖR', tckn: '10000000078' }]));
});
