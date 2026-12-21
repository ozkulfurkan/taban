import { test, expect, APIRequestContext } from '@playwright/test';
import { prisma, RUN, createCompany, createUser, loggedIn, cleanup } from '../security/helpers';

// Satıştan e-Fatura / e-Arşiv gönderimi (sahte entegratör, EINVOICE_MOCK=1: son hanesi çift VKN mükellef,
// 9999999990 gönderimde hata verir). Tüm firma, müşteri ve VKN bilgileri sahtedir.

let A: { companyId: string; owner: APIRequestContext };
let B: { companyId: string; owner: APIRequestContext };

test.beforeAll(async () => {
  A = await createCompany('esend');
  B = await createCompany('esend-b');
  // Ayar kaydı firma e-Fatura alanlarını da yazar (ekran hepsini gönderir); firma bilgisi sonra girilir
  const s = await A.owner.put('/api/settings/einvoice', { data: { integrator: { password: `p-${RUN}`, corporateCode: 'TSTFIRMA02' } } });
  expect(s.status(), await s.text()).toBe(200);
  await prisma.company.update({
    where: { id: A.companyId },
    data: { taxId: '1111111110', address: 'Deneme Sk. 1', taxOffice: 'Deneme VD', city: 'İstanbul', district: 'Güngören' },
  });
});
test.afterAll(async () => { await cleanup(); });

const full = { taxOffice: 'Örnek VD', address: 'Örnek Cd. 5', city: 'Ankara', district: 'Çankaya' };
async function customer(taxId: string | null, extra: Record<string, unknown> = full) {
  return prisma.customer.create({ data: { companyId: A.companyId, name: `ES Müşteri ${RUN} ${Math.random().toString(36).slice(2, 6)}`, currency: 'TRY', taxId, ...extra } });
}
let seq = 0; // mükerrer kayıt korumasına takılmasın diye her satış farklı
async function sale(customerId: string, extra: Record<string, unknown> = {}) {
  const r = await A.owner.post('/api/invoices', { data: { customerId, vatRate: 20, items: [{ description: `Taban ${++seq}`, quantity: 10, unitPrice: 12.5, discount: 10 }], ...extra } });
  expect(r.status(), await r.text()).toBe(200);
  return (await r.json()).id as string;
}
const send = (id: string, data: Record<string, unknown> = {}, who = A.owner) => who.post(`/api/invoices/${id}/einvoice`, { data });

test('mükellefe e-Fatura, değile e-Arşiv; numara seri+yıl+sıra; ikinci gönderim engellenir', async () => {
  const mk = await customer('2222222220');
  const nonMk = await customer('2222222221');
  const inv1 = await sale(mk.id);
  const inv2 = await sale(nonMk.id);

  const pre = await (await A.owner.get(`/api/invoices/${inv1}/einvoice`)).json();
  expect(pre).toMatchObject({ configured: true, missing: [], canSend: true, edocument: null });

  const r1 = await send(inv1);
  expect(r1.status(), await r1.text()).toBe(200);
  const d1 = await r1.json();
  expect(d1).toMatchObject({ kind: 'EFATURA', profile: 'TEMELFATURA', status: 'SENT', attempts: 1 });
  expect(d1.documentNo).toMatch(/^FTR\d{4}\d{9}$/);

  const d2 = await (await send(inv2)).json();
  expect(d2).toMatchObject({ kind: 'EARSIV', profile: 'EARSIVFATURA', status: 'SENT' });
  expect(d2.documentNo).toMatch(/^ARS\d{13}$/);

  // Mükellef sonucu müşteriye önbelleklenir
  expect((await prisma.customer.findUniqueOrThrow({ where: { id: mk.id } })).einvoiceUser).toBe(true);

  // Sıradaki e-Arşiv numarası bir fazlası
  const d3 = await (await send(await sale(nonMk.id))).json();
  expect(Number(d3.documentNo.slice(-9))).toBe(Number(d2.documentNo.slice(-9)) + 1);

  expect((await send(inv1)).status()).toBe(409);

  // Satış GET'i ve listesi e-belgeyi taşır
  expect((await (await A.owner.get(`/api/invoices/${inv1}`)).json()).edocument.documentNo).toBe(d1.documentNo);
  const list = await (await A.owner.get('/api/invoices?page=1&limit=50')).json();
  expect(list.items.find((x: any) => x.id === inv2)?.edocument).toMatchObject({ kind: 'EARSIV', status: 'SENT' });
});

test('eksik bilgi 422 + liste; satış kaydı bozulmaz', async () => {
  const c = await customer('2222222230', { address: null, city: null, district: null, taxOffice: null });
  const inv = await sale(c.id);
  const r = await send(inv);
  expect(r.status()).toBe(422);
  const keys = (await r.json()).missing.map((m: any) => m.key);
  expect(keys).toEqual(expect.arrayContaining(['customer.taxOffice', 'customer.address', 'customer.city', 'customer.district']));
  const noTax = await sale((await customer(null)).id);
  expect((await (await send(noTax)).json()).missing.map((m: any) => m.key)).toContain('customer.taxId');
  const zeroVat = await sale((await customer('2222222231')).id, { vatRate: 0 });
  expect((await (await send(zeroVat)).json()).missing.map((m: any) => m.key)).toContain('invoice.vatRate');
  expect(await prisma.eDocument.count({ where: { invoiceId: { in: [inv, noTax, zeroVat] } } })).toBe(0);
});

test('entegratör hatası: ERROR kaydı, aynı numara ve UUID ile yeniden deneme', async () => {
  const c = await customer('9999999990');
  const inv = await sale(c.id);
  const r = await send(inv);
  expect(r.status()).toBe(502);
  const e = await r.json();
  expect(e).toMatchObject({ status: 'ERROR', attempts: 1 });
  expect(e.message).toContain('deneme hatası');
  // Hatalı belge satışı kilitlemez
  expect((await A.owner.put(`/api/invoices/${inv}`, { data: { notes: 'düzeltildi' } })).status()).toBe(200);

  // Müşteri VKN'si düzeltilir (mükellef değil, önbellek aynı kalır), tekrar denenir: aynı numara ve UUID
  await prisma.customer.update({ where: { id: c.id }, data: { taxId: '9999999991' } });
  const again = await (await send(inv)).json();
  expect(again).toMatchObject({ id: e.id, documentNo: e.documentNo, uuid: e.uuid, status: 'SENT', attempts: 2 });
});

test('gönderilmiş satış: PUT/DELETE 409; sevk fişi değiştirilemez ve silinemez', async () => {
  const c = await customer('2222222241');
  const inv = await sale(c.id);
  expect((await send(inv)).status()).toBe(200);
  const put = await A.owner.put(`/api/invoices/${inv}`, { data: { notes: 'x' } });
  expect(put.status()).toBe(409);
  expect((await put.json()).code).toBe('EINVOICE_LOCKED');
  expect((await A.owner.delete(`/api/invoices/${inv}`)).status()).toBe(409);
  expect(await prisma.invoice.count({ where: { id: inv } })).toBe(1);

  // Sevk fişiyle işlenmiş satış
  const prod = await prisma.product.create({ data: { companyId: A.companyId, name: `ES Ürün ${RUN}`, code: `ES-${RUN}`, unitPrice: 10, currency: 'TRY', unit: 'çift', stock: 100 } });
  const dr = await A.owner.post('/api/dispatches', { data: { customerId: c.id, post: true, vatRate: 20, lines: [{ productId: prod.id, name: 'ES Ürün', qty: 4, unitPrice: 10 }] } });
  expect(dr.status(), await dr.text()).toBeLessThan(300);
  const d = await dr.json();
  const dInv = d.invoice?.id ?? (await prisma.dispatch.findUniqueOrThrow({ where: { id: d.id } })).invoiceId;
  expect(dInv).toBeTruthy();
  const sd = await send(dInv);
  expect(sd.status(), await sd.text()).toBe(200);
  expect((await A.owner.put(`/api/dispatches/${d.id}`, { data: { customerId: c.id, lines: [{ productId: prod.id, name: 'ES Ürün', qty: 5, unitPrice: 10 }] } })).status()).toBe(409);
  expect((await A.owner.delete(`/api/dispatches/${d.id}`)).status()).toBe(409);
  expect(await prisma.invoice.count({ where: { id: dInv } })).toBe(1);
});

test('e-Arşiv iptali kilidi açar; e-Fatura iptal edilemez; PDF ve durum', async () => {
  const arsInv = await sale((await customer('2222222251')).id);
  const ars = await (await send(arsInv)).json();
  const pdf = await A.owner.get(`/api/einvoice/${ars.id}/pdf`);
  expect(pdf.status()).toBe(200);
  expect(pdf.headers()['content-type']).toContain('application/pdf');
  expect((await pdf.body()).subarray(0, 4).toString()).toBe('%PDF');
  const xml = await A.owner.get(`/api/einvoice/${ars.id}/xml`);
  expect(xml.status()).toBe(200);
  expect(xml.headers()['content-disposition']).toContain(`${ars.documentNo}.xml`);
  expect(await xml.text()).toContain(`<ID>${ars.documentNo}</ID>`);
  expect((await B.owner.get(`/api/einvoice/${ars.id}/xml`)).status()).toBe(404);

  const c1 = await A.owner.post(`/api/einvoice/${ars.id}/cancel`);
  expect(c1.status(), await c1.text()).toBe(200);
  expect((await c1.json()).status).toBe('CANCELLED');
  expect((await (await A.owner.post(`/api/einvoice/${ars.id}/refresh`)).json()).status).toBe('CANCELLED');
  // İptal edilen belge satışı kilitlemez; yeniden gönderimde yeni numara alınır, eski kayıt geçmişte kalır
  expect((await A.owner.put(`/api/invoices/${arsInv}`, { data: { notes: 'iptal sonrası' } })).status()).toBe(200);
  const re = await (await send(arsInv)).json();
  expect(re.documentNo).not.toBe(ars.documentNo);
  expect((await prisma.eDocument.findUniqueOrThrow({ where: { id: ars.id } })).invoiceId).toBeNull();

  const efInv = await sale((await customer('2222222260')).id);
  const ef = await (await send(efInv)).json();
  expect((await A.owner.post(`/api/einvoice/${ef.id}/cancel`)).status()).toBe(400);
  const st = await (await A.owner.post(`/api/einvoice/${ef.id}/refresh`)).json();
  expect(st.status).toBe('ACCEPTED');
});

test('iade: referans zorunlu, IADE olarak gönderilir', async () => {
  const c = await customer('2222222271');
  const ret = await sale(c.id, { isReturn: true });
  const r0 = await send(ret);
  expect(r0.status()).toBe(422);
  expect((await r0.json()).missing.map((m: any) => m.key)).toContain('ref');
  const r = await send(ret, { refDocumentNo: 'ars2026000000001', refDate: '2026-12-01' });
  expect(r.status(), await r.text()).toBe(200);
  const d = await r.json();
  expect(d).toMatchObject({ kind: 'EARSIV', status: 'SENT', refDocumentNo: 'ARS2026000000001' });
  expect(d.refDate.slice(0, 10)).toBe('2026-12-01');
});

test('yetki: düzenleyici gönderemez/iptal edemez ama görür; başka firma 404', async () => {
  const inv = await sale((await customer('2222222281')).id);
  const editor = await loggedIn(await createUser(A.companyId, `es-editor-${RUN}`, 'EDITOR', ['invoices', 'customers']));
  const view = await (await editor.get(`/api/invoices/${inv}/einvoice`)).json();
  expect(view.canSend).toBe(false);
  expect((await send(inv, {}, editor)).status()).toBe(403);
  const doc = await (await send(inv)).json();
  expect((await editor.post(`/api/einvoice/${doc.id}/cancel`)).status()).toBe(403);
  expect((await editor.post(`/api/einvoice/${doc.id}/refresh`)).status()).toBe(200);

  expect((await send(inv, {}, B.owner)).status()).toBe(404);
  expect((await B.owner.get(`/api/invoices/${inv}/einvoice`)).status()).toBe(404);
  for (const p of ['refresh', 'cancel']) expect((await B.owner.post(`/api/einvoice/${doc.id}/${p}`)).status()).toBe(404);
  expect((await B.owner.get(`/api/einvoice/${doc.id}/pdf`)).status()).toBe(404);

  // Formdaki seçenek: B'de entegratör yok
  expect(await (await B.owner.get('/api/einvoice/status')).json()).toMatchObject({ configured: false });
  expect(await (await A.owner.get('/api/einvoice/status')).json()).toMatchObject({ configured: true, autoSend: false, canSend: true });
});

test('GİB portalında silindi onayıyla e-belgeli satış silinir: stok geri, e-belge PORTAL_DELETED', async () => {
  const c = await customer('2222222291');
  const prod = await prisma.product.create({ data: { companyId: A.companyId, name: `ES Sil Ürün ${RUN}`, code: `ESS-${RUN}`, unitPrice: 10, currency: 'TRY', unit: 'çift', stock: 50 } });
  const inv = await sale(c.id, { items: [{ productId: prod.id, description: `Sil ${++seq}`, quantity: 6, unitPrice: 10, discount: 0 }] });
  expect((await prisma.product.findUniqueOrThrow({ where: { id: prod.id } })).stock).toBe(44);
  const doc = await (await send(inv)).json();
  expect(doc.status).toBe('SENT');

  // Onaysız: kilitli
  expect((await A.owner.delete(`/api/invoices/${inv}`)).status()).toBe(409);
  // Düzenleyici onayla da silemez
  const editor = await loggedIn(await createUser(A.companyId, `es-del-editor-${RUN}`, 'EDITOR', ['invoices', 'customers']));
  expect((await editor.delete(`/api/invoices/${inv}?gibDeleted=1`)).status()).toBe(403);
  // Başka firma göremez
  expect((await B.owner.delete(`/api/invoices/${inv}?gibDeleted=1`)).status()).toBe(404);

  const r = await A.owner.delete(`/api/invoices/${inv}?gibDeleted=1`);
  expect(r.status(), await r.text()).toBe(200);
  expect(await prisma.invoice.count({ where: { id: inv } })).toBe(0);
  const ed = await prisma.eDocument.findUniqueOrThrow({ where: { id: doc.id } });
  expect(ed.status).toBe('PORTAL_DELETED');
  expect(ed.invoiceId).toBeNull();
  expect((await prisma.product.findUniqueOrThrow({ where: { id: prod.id } })).stock).toBe(50);
  // Aynı numara yeniden kullanılmaz: sonraki gönderim yeni numara alır
  const inv2 = await sale(c.id);
  const doc2 = await (await send(inv2)).json();
  expect(doc2.documentNo).not.toBe(doc.documentNo);
});

test('banka bilgisi faturada okunur satırlar olarak yazılır (ham JSON değil)', async () => {
  await prisma.company.update({
    where: { id: A.companyId },
    data: { bankInfo: JSON.stringify([
      { bankName: 'Örnek Bank TL', iban: 'TR000000000000000000000001', accountName: 'Deneme Taban Ltd' },
      { bankName: 'Örnek Bank USD', iban: 'TR000000000000000000000002', accountName: '' },
    ]) },
  });
  const d = await (await send(await sale((await customer('2222222221')).id))).json();
  expect(d.status).toBe('SENT');
  const xml = await (await A.owner.get(`/api/einvoice/${d.id}/xml`)).text();
  expect(xml).not.toContain('bankName');
  expect(xml).toContain('Banka: Örnek Bank TL · IBAN: TR00 0000 0000 0000 0000 0000 01 · Alıcı: Deneme Taban Ltd');
  expect(xml).toContain('Banka: Örnek Bank USD · IBAN: TR00 0000 0000 0000 0000 0000 02');
  await prisma.company.update({ where: { id: A.companyId }, data: { bankInfo: null } });
});
