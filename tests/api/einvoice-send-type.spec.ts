import { test, expect, APIRequestContext } from '@playwright/test';
import { prisma, RUN, createCompany, cleanup } from '../security/helpers';

// G-44: fatura tipi, senaryo ve kur bilgisi e-Fatura penceresinde seçilir; gönderimde satışa yazılır ve tutarlar yeniden
// hesaplanır. Sahte entegratör (EINVOICE_MOCK=1: son hanesi çift VKN mükellef). Tüm firma ve müşteri bilgileri sahtedir.

let A: { companyId: string; owner: APIRequestContext };

test.beforeAll(async () => {
  A = await createCompany('etype');
  const s = await A.owner.put('/api/settings/einvoice', { data: { integrator: { password: `p-${RUN}`, corporateCode: 'TSTFIRMA03' } } });
  expect(s.status(), await s.text()).toBe(200);
  await prisma.company.update({
    where: { id: A.companyId },
    data: { taxId: '1111111110', address: 'Deneme Sk. 1', taxOffice: 'Deneme VD', city: 'İstanbul', district: 'Güngören', usdToTry: 41.5 },
  });
});
test.afterAll(async () => { await cleanup(); });

const full = { taxOffice: 'Örnek VD', address: 'Örnek Cd. 5', city: 'Ankara', district: 'Çankaya' };
async function customer(taxId: string, currency = 'TRY') {
  return prisma.customer.create({ data: { companyId: A.companyId, name: `ET Müşteri ${RUN} ${Math.random().toString(36).slice(2, 6)}`, currency, taxId, ...full } });
}
let seq = 0;
async function sale(customerId: string, extra: Record<string, unknown> = {}) {
  // 10 × 100 = 1.000 ara toplam, %20 KDV → 1.200
  const r = await A.owner.post('/api/invoices', { data: { customerId, vatRate: 20, items: [{ description: `Taban T${++seq}`, quantity: 10, unitPrice: 100 }], ...extra } });
  expect(r.status(), await r.text()).toBe(200);
  return (await r.json()).id as string;
}
const send = (id: string, data: Record<string, unknown>) => A.owner.post(`/api/invoices/${id}/einvoice`, { data });
const xmlOf = async (docId: string) => (await A.owner.get(`/api/einvoice/${docId}/xml`)).text();
const inv = (id: string) => prisma.invoice.findUniqueOrThrow({ where: { id } });

test('önizleme satış tutarlarını ve kayıtlı türü döndürür', async () => {
  const c = await customer('3333333330');
  const id = await sale(c.id);
  const p = await (await A.owner.get(`/api/invoices/${id}/einvoice`)).json();
  expect(p.customerId).toBe(c.id);
  expect(p.sale).toMatchObject({ subtotal: 1000, vatRate: 20, vatAmount: 200, total: 1200, currency: 'TRY', einvoiceType: 'SATIS' });
  expect(p.rateNote).toBeNull();
});

test('istisna seçilince satışın KDV\'si 0 olur, toplam ve XML güncellenir', async () => {
  const c = await customer('3333333340');
  const id = await sale(c.id);
  const r = await send(id, { vatRate: 20, tax: { einvoiceScenario: 'TEMEL', einvoiceType: 'ISTISNA', exemptionCode: '301' } });
  expect(r.status(), await r.text()).toBe(200);
  const d = await r.json();
  expect(d).toMatchObject({ kind: 'EFATURA', profile: 'TEMELFATURA', status: 'SENT' });
  expect(await inv(id)).toMatchObject({ einvoiceType: 'ISTISNA', exemptionCode: '301', vatRate: 0, vatAmount: 0, total: 1000 });
  const xml = await xmlOf(d.id);
  expect(xml).toContain('<InvoiceTypeCode>ISTISNA</InvoiceTypeCode>');
  expect(xml).toContain('301');
  expect(xml).toContain('<PayableAmount><Currency>TRY</Currency><Amount>1000.00</Amount></PayableAmount>');
});

test('ticari senaryo ve tevkifat: toplam düşer, ödeme durumu yeni toplama göre', async () => {
  const c = await customer('3333333350');
  const id = await sale(c.id);
  // 1.060'ın 1.060'ı ödendi: tevkifattan sonra satış tam ödenmiş olur
  await prisma.invoice.update({ where: { id }, data: { paidAmount: 1060, status: 'PARTIAL' } });
  const r = await send(id, { vatRate: 20, tax: { einvoiceScenario: 'TICARI', einvoiceType: 'TEVKIFAT', withholdingCode: '609', withholdingRate: 7 } });
  expect(r.status(), await r.text()).toBe(200);
  expect(await r.json()).toMatchObject({ kind: 'EFATURA', profile: 'TICARIFATURA' });
  expect(await inv(id)).toMatchObject({ einvoiceScenario: 'TICARI', einvoiceType: 'TEVKIFAT', vatAmount: 200, withholdingAmount: 140, total: 1060, status: 'PAID' });
});

test('hatalı seçim satışı değiştirmez: tevkifatta KDV 0 → 400, kod yok → 400', async () => {
  const c = await customer('3333333360');
  const id = await sale(c.id);
  const r1 = await send(id, { vatRate: 0, tax: { einvoiceScenario: 'TEMEL', einvoiceType: 'TEVKIFAT', withholdingCode: '609', withholdingRate: 7 } });
  expect(r1.status()).toBe(400);
  const r2 = await send(id, { vatRate: 20, tax: { einvoiceScenario: 'TEMEL', einvoiceType: 'ISTISNA' } });
  expect(r2.status()).toBe(400);
  expect(await inv(id)).toMatchObject({ einvoiceType: 'SATIS', vatRate: 20, total: 1200 });
  expect(await prisma.eDocument.count({ where: { invoiceId: id } })).toBe(0);
});

test('e-Arşiv müşteriye ticari ya da ihraç kayıtlı 422; satış değişmez', async () => {
  const c = await customer('3333333371');
  const id = await sale(c.id);
  // Mükellef olmadığı pencerede sorgulanır (önbelleğe yazılır)
  const chk = await A.owner.post('/api/einvoice/check-user', { data: { customerId: c.id } });
  expect(await chk.json()).toMatchObject({ einvoiceUser: false });
  const r1 = await send(id, { vatRate: 20, tax: { einvoiceScenario: 'TICARI', einvoiceType: 'SATIS' } });
  expect(r1.status()).toBe(422);
  const r2 = await send(id, { vatRate: 20, tax: { einvoiceScenario: 'TEMEL', einvoiceType: 'IHRACKAYITLI', exemptionCode: '701' } });
  expect(r2.status()).toBe(422);
  expect(await inv(id)).toMatchObject({ einvoiceScenario: 'TEMEL', einvoiceType: 'SATIS', total: 1200 });
  // Temel + satış e-Arşiv olarak gider
  const r3 = await send(id, { vatRate: 20, tax: { einvoiceScenario: 'TEMEL', einvoiceType: 'SATIS' } });
  expect(await r3.json()).toMatchObject({ kind: 'EARSIV', profile: 'EARSIVFATURA', status: 'SENT' });
});

test('dövizli satış: kur bilgisi önerilir, gönderilen metin XML notuna yazılır; boşsa yazılmaz', async () => {
  const c = await customer('3333333380', 'USD');
  const id = await sale(c.id, { currency: 'USD' });
  const p = await (await A.owner.get(`/api/invoices/${id}/einvoice`)).json();
  expect(p.rateNote).toMatch(/^1 USD = [\d.]+,\d{5} TL$/);
  const d = await (await send(id, { rateNote: '1 USD = 41,50000 TL', tax: { einvoiceScenario: 'TEMEL', einvoiceType: 'SATIS' } })).json();
  expect(d.status).toBe('SENT');
  expect(await xmlOf(d.id)).toContain('<Note>1 USD = 41,50000 TL</Note>');

  const id2 = await sale(c.id, { currency: 'USD' });
  const d2 = await (await send(id2, { rateNote: '   ' })).json();
  expect(await xmlOf(d2.id)).not.toContain('1 USD =');
});

test('gönderilmiş satışta tür değiştirilemez (409)', async () => {
  const c = await customer('3333333390');
  const id = await sale(c.id);
  expect((await send(id, {})).status()).toBe(200);
  const r = await send(id, { vatRate: 20, tax: { einvoiceScenario: 'TEMEL', einvoiceType: 'ISTISNA', exemptionCode: '301' } });
  expect(r.status()).toBe(409);
  expect(await inv(id)).toMatchObject({ einvoiceType: 'SATIS', total: 1200 });
});
