import { test, expect, APIRequestContext } from '@playwright/test';
import { prisma, RUN, createCompany, createUser, loggedIn, cleanup } from './helpers';

// G-16 Raporlar: Satış ve Alış. Bilinen bir veri setiyle döviz, kur, birim, iade/iptal ve gruplama sonuçları elle
// hesaplanan değerlerle karşılaştırılır. Dönem 2025-03 (CI'da TCMB'ye bağlanılmaz: RATES_OFFLINE=1).
let A: { companyId: string; owner: APIRequestContext };
let B: { companyId: string; owner: APIRequestContext };
let viewerNoReports: APIRequestContext; let reporter: APIRequestContext; let usta: APIRequestContext;
const ids: Record<string, string> = {};
const Q = 'from=2025-03-01&to=2025-03-31';
const day = (s: string) => new Date(`${s}T09:00:00.000Z`);

test.beforeAll(async () => {
  A = await createCompany('rapor-a');
  B = await createCompany('rapor-b');
  viewerNoReports = await loggedIn(await createUser(A.companyId, 'rapor-yok', 'EDITOR', ['orders']));
  reporter = await loggedIn(await createUser(A.companyId, 'rapor-var', 'VIEWER', ['reports']));
  usta = await loggedIn(await createUser(A.companyId, 'rapor-usta', 'EDITOR', ['orders-view', 'material-orders']));
  // Kayıtlı kur yoksa firmanın kuru: EUR 40 (2025-03-12 için tabloda EUR kuru yok)
  await prisma.company.update({ where: { id: A.companyId }, data: { usdToTry: 99, eurToTry: 40 } });
  // USD kuru: 2025-03-01 ve 2025-03-11 → 36 (aradaki günler önceki iş gününün kurunu alır)
  await prisma.exchangeRate.deleteMany({ where: { currency: 'USD', date: { gte: new Date('2025-01-01T00:00:00Z'), lte: new Date('2025-03-31T00:00:00Z') } } });
  for (const d of ['2025-01-02', '2025-03-01', '2025-03-11']) {
    await prisma.exchangeRate.create({ data: { currency: 'USD', date: new Date(`${d}T00:00:00Z`), rate: 36 } });
  }
  await prisma.exchangeRate.deleteMany({ where: { currency: 'EUR', date: { lte: new Date('2025-03-31T00:00:00Z') } } });

  const k1 = await prisma.customerCategory.create({ data: { companyId: A.companyId, name: `Toptan ${RUN}` } });
  const k2 = await prisma.customerCategory.create({ data: { companyId: A.companyId, name: `İhracat ${RUN}` } });
  const c1 = await prisma.customer.create({ data: { companyId: A.companyId, name: `TL Müşteri ${RUN}`, currency: 'TRY', categoryId: k1.id } });
  const c2 = await prisma.customer.create({ data: { companyId: A.companyId, name: `USD Müşteri ${RUN}`, currency: 'USD', categoryId: k2.id } });
  const c3 = await prisma.customer.create({ data: { companyId: A.companyId, name: `EUR Müşteri ${RUN}`, currency: 'EUR' } });
  const pc = await prisma.productCategory.create({ data: { companyId: A.companyId, name: `Taban ${RUN}` } });
  const p1 = await prisma.product.create({ data: { companyId: A.companyId, name: `Taban Çift ${RUN}`, code: 'T1', unit: 'çift', categoryId: pc.id } });
  const p2 = await prisma.product.create({ data: { companyId: A.companyId, name: `TPU Ton ${RUN}`, code: 'H2', unit: 'ton' } });
  const p3 = await prisma.product.create({ data: { companyId: A.companyId, name: `PVC Kg ${RUN}`, code: 'H3', unit: 'kg' } });
  Object.assign(ids, { c1: c1.id, c2: c2.id, c3: c3.id, k1: k1.id, k2: k2.id, p1: p1.id, p2: p2.id, p3: p3.id });

  const inv = (no: string, customerId: string, currency: string, date: string, vatRate: number, items: Array<{ productId?: string; unit?: string; description: string; quantity: number; total: number }>, extra: any = {}) =>
    prisma.invoice.create({ data: {
      companyId: A.companyId, customerId, invoiceNo: `${no}-${RUN}`, date: day(date), currency, vatRate,
      subtotal: items.reduce((s, i) => s + i.total, 0), total: items.reduce((s, i) => s + i.total, 0) * (1 + vatRate / 100),
      items: { create: items.map(i => ({ ...i, unitPrice: i.total / i.quantity })) }, ...extra,
    } });
  ids.s1 = (await inv('S1', c1.id, 'TRY', '2025-03-10', 20, [{ productId: p1.id, unit: 'çift', description: 'Taban', quantity: 100, total: 1000 }])).id;
  ids.s2 = (await inv('S2', c2.id, 'USD', '2025-03-11', 0, [
    { productId: p2.id, unit: 'ton', description: 'TPU', quantity: 2, total: 500 },
    { productId: p3.id, unit: 'kg', description: 'PVC', quantity: 300, total: 300 },
  ])).id;
  ids.s3 = (await inv('S3', c3.id, 'EUR', '2025-03-12', 0, [{ description: 'Nakliye', quantity: 1, total: 50 }])).id;
  await inv('R1', c1.id, 'TRY', '2025-03-15', 20, [{ productId: p1.id, unit: 'çift', description: 'Taban', quantity: 10, total: 100 }], { isReturn: true });
  await inv('C1', c1.id, 'TRY', '2025-03-16', 0, [{ productId: p1.id, unit: 'çift', description: 'Taban', quantity: 999, total: 9999 }], { status: 'CANCELLED' });
  await inv('D1', c1.id, 'TRY', '2025-03-17', 0, [{ productId: p1.id, unit: 'çift', description: 'Taban', quantity: 999, total: 9999 }], { status: 'DRAFT' });
  await inv('X1', c1.id, 'TRY', '2025-04-02', 0, [{ productId: p1.id, unit: 'çift', description: 'Taban', quantity: 5, total: 50 }]);
  // Önceki dönem (2025-01-29..2025-02-28): 450 TL
  await inv('P0', c1.id, 'TRY', '2025-02-20', 0, [{ productId: p1.id, unit: 'çift', description: 'Taban', quantity: 45, total: 450 }]);
  // USD müşteri S2'yi tam ödedi (ödeme durumu: tahsil edildi)
  await prisma.payment.create({ data: { companyId: A.companyId, type: 'RECEIVED', customerId: c2.id, amount: 800, currency: 'USD', date: day('2025-03-20') } });

  // Alışlar
  const sc = await prisma.supplierCategory.create({ data: { companyId: A.companyId, name: `Granül ${RUN}` } });
  const sup = await prisma.supplier.create({ data: { companyId: A.companyId, name: `Tedarikçi ${RUN}`, currency: 'TRY', categoryId: sc.id } });
  const mat = await prisma.material.create({ data: { companyId: A.companyId, name: `TPU Granül ${RUN}`, pricePerKg: 2 } });
  ids.sup = sup.id; ids.sc = sc.id; ids.mat = mat.id;
  await prisma.purchase.create({ data: { companyId: A.companyId, supplierId: sup.id, date: day('2025-03-20'), currency: 'TRY', total: 2250,
    purchaseMaterials: { create: [{ materialId: mat.id, kgAmount: 1000, pricePerKg: 2, unit: 'kg' }, { productId: p1.id, kgAmount: 50, pricePerKg: 5, unit: 'çift' }] } } });
  await prisma.purchase.create({ data: { companyId: A.companyId, supplierId: sup.id, date: day('2025-03-21'), currency: 'TRY', total: 700 } });
});
test.afterAll(async () => { await viewerNoReports.dispose(); await reporter.dispose(); await usta.dispose(); await cleanup(); });

const close = (a: number, b: number, eps = 0.01) => expect(Math.abs(a - b), `${a} ≈ ${b}`).toBeLessThan(eps);

test('satış özeti: döviz başına net/brüt, iade düşülür, iptal ve taslak yok, kur ve birimler', async () => {
  const r = await A.owner.get(`/api/reports/sales-purchases?side=sales&${Q}`);
  expect(r.status(), await r.text()).toBe(200);
  const d = await r.json();
  const cur = Object.fromEntries(d.summary.byCurrency.map((c: any) => [c.currency, c]));
  close(cur.TRY.net, 900); close(cur.TRY.gross, 1080); close(cur.TRY.returnsNet, -100);
  close(cur.USD.net, 800); close(cur.USD.gross, 800);
  close(cur.EUR.net, 50);
  // TL genel toplam: 900 + 800×36 (TCMB) + 50×40 (EUR kuru yok → firma kuru)
  close(d.summary.total.net, 31700);
  expect(d.rates.missingDays).toContain('2025-03-12');
  const qty = Object.fromEntries(d.summary.qtyByUnit.map((q: any) => [q.unit, q.qty]));
  expect(qty).toEqual({ 'çift': 90, kg: 2300 }); // ton → kg; serbest kalem miktara girmez
  expect(d.summary.docCount).toBe(3);
  expect(d.summary.returnCount).toBe(1);
  expect(d.summary.partyCount).toBe(3);
  // Önceki dönem 450 TL → 31700'e değişim
  close(d.summary.change.totalNet, ((31700 - 450) / 450) * 100, 0.1);
  // USD karşılığı genel toplam: belge tarihindeki USD kuru (36) ile
  const u = await (await A.owner.get(`/api/reports/sales-purchases?side=sales&${Q}&target=USD`)).json();
  close(u.summary.total.net, 800 + 900 / 36 + 2000 / 36, 0.02);
});

test('ürüne ve müşteri kategorisine göre satırlar; ortalama fiyat; detay', async () => {
  const r = await (await A.owner.get(`/api/reports/sales-purchases/rows?side=sales&groupBy=product&${Q}`)).json();
  const row = (k: string) => r.rows.find((x: any) => x.key === k);
  expect(row(ids.p1).qty).toBe(90); expect(row(ids.p1).unit).toBe('çift');
  close(row(ids.p1).byCurrency[0].net, 900); close(row(ids.p1).byCurrency[0].avgUnitPrice, 10);
  expect(row(ids.p2).qty).toBe(2000); expect(row(ids.p2).unit).toBe('kg');
  close(row(ids.p2).byCurrency[0].avgUnitPrice, 0.25);
  expect(row('free:Nakliye').unit).toBeNull();
  // Sıralama: TL karşılığı büyükten küçüğe (P2 14.400 TL en üstte)
  expect(r.rows[0].key).toBe(ids.p2);
  const share = r.rows.reduce((s: number, x: any) => s + x.share, 0);
  close(share, 100, 0.1);
  expect(r.subtotals.byUnit.find((x: any) => x.unit === 'kg').qty).toBe(2300);

  const k = await (await A.owner.get(`/api/reports/sales-purchases/rows?side=sales&groupBy=customerCategory&${Q}`)).json();
  const kr = (key: string) => k.rows.find((x: any) => x.key === key);
  close(kr(ids.k1).byCurrency[0].net, 900);
  expect(kr(ids.k2).qtyByUnit).toEqual([{ unit: 'kg', qty: 2300 }]);
  expect(kr('__none__').name).toBe('Kategorisiz');
  // Filtre: yalnız K2 kategorisi
  const f = await (await A.owner.get(`/api/reports/sales-purchases?side=sales&${Q}&customerCategoryIds=${ids.k2}`)).json();
  close(f.summary.total.net, 28800);

  const docs = await (await A.owner.get(`/api/reports/sales-purchases/docs?side=sales&groupBy=product&${Q}&key=${ids.p1}`)).json();
  expect(docs.length).toBe(2); // satış + iade
  expect(docs.find((x: any) => x.isReturn).qty).toBe(-10);
});

test('ödeme durumu filtresi (en eskiden kapatma) ve birim/döviz filtreleri', async () => {
  const paid = await (await A.owner.get(`/api/reports/sales-purchases?side=sales&${Q}&payment=paid`)).json();
  expect(paid.summary.byCurrency.map((c: any) => c.currency)).toEqual(['USD']);
  const pending = await (await A.owner.get(`/api/reports/sales-purchases?side=sales&${Q}&payment=pending`)).json();
  expect(pending.summary.byCurrency.map((c: any) => c.currency).sort()).toEqual(['EUR', 'TRY']);
  const kg = await (await A.owner.get(`/api/reports/sales-purchases?side=sales&${Q}&units=kg`)).json();
  expect(kg.summary.qtyByUnit).toEqual([{ unit: 'kg', qty: 2300 }]);
  const usd = await (await A.owner.get(`/api/reports/sales-purchases?side=sales&${Q}&currencies=USD`)).json();
  close(usd.summary.total.net, 28800);
});

test('alış özeti: hammadde kg, ürün birimi, kalemsiz alış; tedarikçi kategorisi', async () => {
  const d = await (await A.owner.get(`/api/reports/sales-purchases?side=purchases&${Q}`)).json();
  close(d.summary.byCurrency[0].net, 2000 + 250 + 700);
  const qty = Object.fromEntries(d.summary.qtyByUnit.map((q: any) => [q.unit, q.qty]));
  expect(qty).toEqual({ kg: 1000, 'çift': 50 });
  const rows = await (await A.owner.get(`/api/reports/sales-purchases/rows?side=purchases&groupBy=product&${Q}`)).json();
  expect(rows.rows.find((x: any) => x.key === `m:${ids.mat}`).qty).toBe(1000);
  close(rows.rows.find((x: any) => x.key === 'nolines').revenueTarget, 700);
  const cat = await (await A.owner.get(`/api/reports/sales-purchases/rows?side=purchases&groupBy=supplierCategory&${Q}`)).json();
  close(cat.rows.find((x: any) => x.key === ids.sc).revenueTarget, 2950);
});

test('erişim: rapor izni, kısıtlı profil, firma ayrımı; kayıtlı filtreler kullanıcıya özel', async () => {
  expect((await viewerNoReports.get(`/api/reports/sales-purchases?${Q}`)).status()).toBe(403);
  expect((await usta.get(`/api/reports/sales-purchases?${Q}`)).status()).toBe(403);
  expect((await reporter.get(`/api/reports/sales-purchases?${Q}`)).status()).toBe(200);
  expect((await reporter.get('/api/reports/options')).status()).toBe(200);
  // B firması A'nın verisini görmez
  const b = await (await B.owner.get(`/api/reports/sales-purchases?side=sales&${Q}`)).json();
  expect(b.summary.docCount).toBe(0);
  expect(JSON.stringify(await (await B.owner.get(`/api/reports/sales-purchases/docs?side=sales&groupBy=product&${Q}&key=${ids.p1}`)).json())).toBe('[]');
  // Görüntüleyici kendi favorisini kaydedip silebilir
  const s = await reporter.post('/api/reports/saved', { data: { name: 'Mart USD', kind: 'sales-purchases', params: { currencies: 'USD' } } });
  expect(s.status(), await s.text()).toBe(201);
  const id = (await s.json()).id;
  expect((await (await A.owner.get('/api/reports/saved')).json()).map((x: any) => x.id)).not.toContain(id);
  expect((await A.owner.delete(`/api/reports/saved/${id}`)).status()).toBe(404);
  expect((await reporter.delete(`/api/reports/saved/${id}`)).status()).toBe(200);
});

test('dashboard: bu ay satılan / alınan miktarlar birim başına', async () => {
  const d = await (await A.owner.get('/api/dashboard')).json();
  expect(d.monthlyQtyByUnit).toBeTruthy();
  expect(Array.isArray(d.monthlyQtyByUnit.sold)).toBe(true);
});
