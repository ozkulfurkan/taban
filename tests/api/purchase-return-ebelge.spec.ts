import { test, expect, APIRequestContext } from '@playwright/test';
import { prisma, RUN, createCompany, createUser, loggedIn, cleanup } from '../security/helpers';

// Tedarikçiye iade e-belgeleri: iade faturası (IADE, alıcı tedarikçi) ve e-İrsaliye (sahte entegratör, EINVOICE_MOCK=1:
// çift haneyle biten VKN mükellef, 9999999990 gönderimde hata verir). Tüm firma, tedarikçi, şoför ve VKN/TCKN bilgileri sahtedir.
let A: { companyId: string; owner: APIRequestContext };
let B: { companyId: string; owner: APIRequestContext };
let editor: APIRequestContext;
let material: string;

const T = { vehiclePlate: '34 TST 002', driverName: 'Deneme Şoför', driverTckn: '10000000146' };
const full = { taxOffice: 'Örnek VD', address: 'Örnek Cd. 7', city: 'Bursa', district: 'Nilüfer', postalCode: '16110' };

test.beforeAll(async () => {
  A = await createCompany('pret');
  B = await createCompany('pret-b');
  const s = await A.owner.put('/api/settings/einvoice', { data: { integrator: { password: `p-${RUN}`, corporateCode: 'TSTFIRMA05', seriesIrsaliye: 'TIR' } } });
  expect(s.status(), await s.text()).toBe(200);
  await prisma.company.update({
    where: { id: A.companyId },
    data: { taxId: '1111111110', address: 'Deneme Sk. 1', taxOffice: 'Deneme VD', city: 'İstanbul', district: 'Güngören', postalCode: '34160' },
  });
  material = (await prisma.material.create({ data: { companyId: A.companyId, name: `Granül ${RUN}`, pricePerKg: 2, currency: 'TRY', stock: 500 } })).id;
  editor = await loggedIn(await createUser(A.companyId, 'pret-ed', 'EDITOR', ['purchases']));
});
test.afterAll(async () => { await editor.dispose(); await cleanup(); });

async function supplier(taxId: string | null, extra: Record<string, unknown> = full) {
  return (await prisma.supplier.create({ data: { companyId: A.companyId, name: `İade Tedarikçi ${RUN} ${Math.random().toString(36).slice(2, 6)}`, currency: 'TRY', taxId, ...extra } })).id;
}
async function ret(supplierId: string, qty = 5, vatRate = 20) {
  const r = await A.owner.post('/api/purchases', { data: { supplierId, isReturn: true, vatRate, items: [{ materialId: material, qty, unitPrice: 2 }] } });
  expect(r.status(), await r.text()).toBe(201);
  return (await r.json()).id as string;
}
const REF = { refDocumentNo: 'ABC2026000000077', refDate: '2026-11-20' };

test('iade faturası: e-Fatura mükellefi tedarikçiye IADE, referans ve alıcı tedarikçi; iade kilitlenir', async () => {
  const sid = await supplier('3333333330');
  const id = await ret(sid);
  const pre = await (await A.owner.get(`/api/purchases/${id}/einvoice`)).json();
  expect(pre).toMatchObject({ configured: true, missing: [], needsRef: true, canSend: true, edocument: null });

  // Referans olmadan gönderilmez
  const noRef = await A.owner.post(`/api/purchases/${id}/einvoice`, { data: {} });
  expect(noRef.status()).toBe(422);
  expect((await noRef.json()).missing.map((m: any) => m.key)).toEqual(['ref']);

  const r = await A.owner.post(`/api/purchases/${id}/einvoice`, { data: REF });
  expect(r.status(), await r.text()).toBe(200);
  const doc = await r.json();
  expect(doc).toMatchObject({ kind: 'EFATURA', profile: 'TEMELFATURA', status: 'SENT', purchaseId: id, refDocumentNo: REF.refDocumentNo });
  expect((await A.owner.post(`/api/purchases/${id}/einvoice`, { data: REF })).status()).toBe(409);

  const xml = await (await A.owner.get(`/api/einvoice/${doc.id}/xml`)).text();
  expect(xml).toContain('IADE');
  expect(xml).toContain(REF.refDocumentNo);
  expect(xml).toContain('3333333330');
  // Mükellefiyet tedarikçide önbelleğe alınır
  expect((await prisma.supplier.findUniqueOrThrow({ where: { id: sid } })).einvoiceUser).toBe(true);

  // Detay belgeyi taşır; gönderilmiş iade değiştirilemez ve silinemez
  const detail = await (await A.owner.get(`/api/purchases/${id}`)).json();
  expect(detail.edocument).toMatchObject({ documentNo: doc.documentNo });
  const put = await A.owner.put(`/api/purchases/${id}`, { data: { notes: 'değişiklik' } });
  expect(put.status()).toBe(409);
  expect((await put.json()).code).toBe('EINVOICE_LOCKED');
  expect((await A.owner.delete(`/api/purchases/${id}`)).status()).toBe(409);
});

test('mükellef olmayan tedarikçiye e-Arşiv; iptal edilince iade silinebilir', async () => {
  const id = await ret(await supplier('3333333331'));
  const doc = await (await A.owner.post(`/api/purchases/${id}/einvoice`, { data: REF })).json();
  expect(doc).toMatchObject({ kind: 'EARSIV', profile: 'EARSIVFATURA', status: 'SENT' });
  const c = await A.owner.post(`/api/einvoice/${doc.id}/cancel`);
  expect(c.status(), await c.text()).toBe(200);
  expect((await A.owner.delete(`/api/purchases/${id}`)).status()).toBe(200);
  // e-belge kaydı geçmişte kalır, iade bağı kalkar
  expect(await prisma.eDocument.findUniqueOrThrow({ where: { id: doc.id } })).toMatchObject({ status: 'CANCELLED', purchaseId: null });
});

test('eksikler: tedarikçi adresi, KDV; pencereden kaydedilir; alış (iade değil) için gönderilmez', async () => {
  const sid = await supplier('3333333340', { address: null, city: null, district: null, taxOffice: null, postalCode: null });
  const id = await ret(sid, 6, 0);
  const pre = await (await A.owner.get(`/api/purchases/${id}/einvoice`)).json();
  expect(pre.missing.map((m: any) => m.key)).toEqual(expect.arrayContaining(['supplier.taxOffice', 'supplier.address', 'supplier.city', 'supplier.district', 'purchase.vatRate']));

  // Eksik tedarikçi bilgileri pencereden kaydedilir (posta kodu doğrulanır)
  const bad = await A.owner.patch('/api/einvoice/missing', { data: { purchaseId: id, supplier: { postalCode: '123' } } });
  expect(bad.status()).toBe(400);
  const ok = await A.owner.patch('/api/einvoice/missing', { data: { purchaseId: id, supplier: full } });
  expect(ok.status(), await ok.text()).toBe(200);
  expect(await prisma.supplier.findUniqueOrThrow({ where: { id: sid } })).toMatchObject(full);
  // Başka firmanın iadesiyle kaydedilemez; yetkisiz kullanıcı kaydedemez
  expect((await B.owner.patch('/api/einvoice/missing', { data: { purchaseId: id, supplier: { city: 'X' } } })).status()).toBe(404);
  expect((await editor.patch('/api/einvoice/missing', { data: { purchaseId: id, supplier: { city: 'X' } } })).status()).toBe(403);

  const again = await (await A.owner.get(`/api/purchases/${id}/einvoice`)).json();
  expect(again.missing.map((m: any) => m.key)).toEqual(['purchase.vatRate']);

  const purchase = (await (await A.owner.post('/api/purchases', { data: { supplierId: sid, vatRate: 20, items: [{ materialId: material, qty: 1, unitPrice: 2 }] } })).json()).id;
  const nr = await A.owner.post(`/api/purchases/${purchase}/einvoice`, { data: REF });
  expect(nr.status()).toBe(422);
  expect((await nr.json()).missing.map((m: any) => m.key)).toContain('purchase.isReturn');
  expect((await A.owner.post(`/api/purchases/${purchase}/edespatch`, { data: { transport: T } })).status()).toBe(400);
});

test('e-İrsaliye: alıcı tedarikçi, taşıma bilgileri saklanır; hata sonrası aynı numarayla yeniden denenir', async () => {
  const sid = await supplier('9999999990');
  const id = await ret(sid, 7);
  const pre = await (await A.owner.get(`/api/purchases/${id}/edespatch`)).json();
  expect(pre).toMatchObject({ configured: true, missing: [], blocking: [], canSend: true });
  expect(pre.lines).toEqual([expect.objectContaining({ quantity: 7, unit: 'kg' })]);

  // Plaka eksik: 422; geçersiz dorse: 400
  const miss = await A.owner.post(`/api/purchases/${id}/edespatch`, { data: { transport: { ...T, vehiclePlate: '' } } });
  expect(miss.status()).toBe(422);
  expect((await miss.json()).missing.map((m: any) => m.key)).toEqual(['dispatch.vehiclePlate']);
  expect((await A.owner.post(`/api/purchases/${id}/edespatch`, { data: { transport: { ...T, trailerPlate: 'XX' } } })).status()).toBe(400);

  // 9999999990: sahte entegratör hata verir
  const e1 = await A.owner.post(`/api/purchases/${id}/edespatch`, { data: { transport: { ...T, trailerPlate: '34 DRS 01' } } });
  expect(e1.status()).toBe(502);
  const err = await e1.json();
  expect(err).toMatchObject({ kind: 'EIRSALIYE', status: 'ERROR', purchaseDespatchId: id });
  const kept = await (await A.owner.get(`/api/purchases/${id}/edespatch`)).json();
  expect(kept.dispatch).toMatchObject({ vehiclePlate: '34 TST 002', trailerPlate: '34DRS01', driverName: 'Deneme Şoför', edocument: { status: 'ERROR' } });

  // VKN düzeltilince aynı belge numarasıyla gönderilir
  await A.owner.patch('/api/einvoice/missing', { data: { purchaseId: id, supplier: { taxId: '3333333350' } } });
  const r = await A.owner.post(`/api/purchases/${id}/edespatch`, { data: { transport: T } });
  expect(r.status(), await r.text()).toBe(200);
  const doc = await r.json();
  expect(doc).toMatchObject({ id: err.id, documentNo: err.documentNo, status: 'SENT', attempts: 2 });
  expect(doc.documentNo).toMatch(/^TIR\d{4}\d{9}$/);
  const xml = await (await A.owner.get(`/api/einvoice/${doc.id}/xml`)).text();
  expect(xml).toContain('3333333350');
  expect(xml).toContain('<cbc:CityName>Bursa</cbc:CityName><cbc:PostalZone>16110</cbc:PostalZone>');
  expect(xml).toContain('<cbc:DeliveredQuantity unitCode="KGM">7</cbc:DeliveredQuantity>');
  expect((await A.owner.post(`/api/purchases/${id}/edespatch`, { data: { transport: T } })).status()).toBe(409);
  // Yeni plaka kayıtlı listeye eklenir
  expect((await prisma.eInvoiceSettings.findUniqueOrThrow({ where: { companyId: A.companyId } })).vehiclePlates).toContain('34TST002');

  // İrsaliye gönderildikten sonra iade faturası irsaliyeyi taşır
  const pv = await (await A.owner.get(`/api/purchases/${id}/einvoice`)).json();
  expect(pv.irsaliyeNo).toBe(doc.documentNo);
  const inv = await (await A.owner.post(`/api/purchases/${id}/einvoice`, { data: REF })).json();
  const ixml = await (await A.owner.get(`/api/einvoice/${inv.id}/xml`)).text();
  expect(ixml).toContain(doc.documentNo);
  // e-İrsaliye penceresi iade faturasını fatura bilgisi olarak önerir
  expect((await (await A.owner.get(`/api/purchases/${id}/edespatch`)).json()).invoiceRef).toMatchObject({ no: inv.documentNo });
});

test('yetki ve firma ayrımı', async () => {
  const id = await ret(await supplier('3333333360'));
  expect((await editor.post(`/api/purchases/${id}/einvoice`, { data: REF })).status()).toBe(403);
  expect((await editor.post(`/api/purchases/${id}/edespatch`, { data: { transport: T } })).status()).toBe(403);
  expect((await B.owner.get(`/api/purchases/${id}/einvoice`)).status()).toBe(404);
  expect((await B.owner.get(`/api/purchases/${id}/edespatch`)).status()).toBe(404);
  expect((await B.owner.post(`/api/purchases/${id}/einvoice`, { data: REF })).status()).toBe(404);
  expect((await B.owner.post(`/api/purchases/${id}/edespatch`, { data: { transport: T } })).status()).toBe(404);
});

test('tedarikçi API il, ilçe, posta kodu ve vergi dairesini kaydeder; geçersiz posta kodu 400', async () => {
  const r = await A.owner.post('/api/suppliers', { data: { name: `Adresli ${RUN}`, currency: 'TRY', taxId: '3333333370', ...full } });
  expect(r.ok(), await r.text()).toBe(true);
  const id = (await r.json()).id;
  expect(await prisma.supplier.findUniqueOrThrow({ where: { id } })).toMatchObject(full);
  expect((await A.owner.put(`/api/suppliers/${id}`, { data: { name: `Adresli ${RUN}`, postalCode: '12' } })).status()).toBe(400);
  // Gönderilmeyen e-belge alanı silinmez (eski istemciler bu alanları göndermez)
  const u = await A.owner.put(`/api/suppliers/${id}`, { data: { name: `Adresli ${RUN}`, taxId: '3333333370', address: full.address, city: 'İzmir' } });
  expect(u.status(), await u.text()).toBe(200);
  expect(await prisma.supplier.findUniqueOrThrow({ where: { id } })).toMatchObject({ ...full, city: 'İzmir' });
});
