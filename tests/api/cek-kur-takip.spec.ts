import { test, expect, APIRequestContext } from '@playwright/test';
import { prisma, RUN, createCompany, cleanup } from '../security/helpers';

// Kur takipli çek: kayıt, doğrulama, "kurTakip=1" listesi (durumdan bağımsız), düzenleme, firma ayrımı.

let A: { companyId: string; owner: APIRequestContext };
let B: { companyId: string; owner: APIRequestContext };

test.beforeAll(async () => {
  A = await createCompany('kurcek');
  B = await createCompany('kurcek-b');
  // Kur boş bırakılan çek için o günün kuru (eski bir tarih: başka testlerle çakışmaz)
  await prisma.exchangeRate.upsert({
    where: { currency_date: { currency: 'USD', date: new Date('2003-06-01T00:00:00Z') } },
    update: { rate: 1.5 }, create: { currency: 'USD', date: new Date('2003-06-01T00:00:00Z'), rate: 1.5 },
  });
});
test.afterAll(async () => { await cleanup(); });

const uniq = (p: string) => `${p} ${RUN} ${Math.random().toString(36).slice(2, 7)}`;
const day = (offset: number) => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);

async function customer(owner: APIRequestContext) {
  const r = await owner.post('/api/customers', { data: { name: uniq('Müşteri'), currency: 'TRY' } });
  expect(r.ok(), await r.text()).toBeTruthy();
  return r.json();
}
const post = (owner: APIRequestContext, data: any) => owner.post('/api/cek', {
  data: { borclu: uniq('Borçlu'), cekSahibi: 'Deneme Sahip', tutar: 100000, currency: 'TRY', vadesi: day(30), seriNo: uniq('K'), ...data },
});

test('kur takipli çek kaydı: döviz ve kur saklanır; kur boşsa o günün kuru yazılır', async () => {
  const cust = await customer(A.owner);
  const r = await post(A.owner, { customerId: cust.id, kurTakip: true, kurDoviz: 'USD', kurAlisKuru: 40 });
  expect(r.status(), await r.text()).toBe(201);
  const c = await r.json();
  expect([c.kurTakip, c.kurDoviz, c.kurAlisKuru]).toEqual([true, 'USD', 40]);

  const r2 = await post(A.owner, { customerId: cust.id, kurTakip: true, kurDoviz: 'USD', islemTarihi: '2003-06-02T12:00' });
  expect(r2.status(), await r2.text()).toBe(201);
  expect((await r2.json()).kurAlisKuru).toBe(1.5);

  // İşaretsiz çekte döviz/kur yazılmaz
  const r3 = await post(A.owner, { customerId: cust.id, kurDoviz: 'USD', kurAlisKuru: 40 });
  const c3 = await r3.json();
  expect([c3.kurTakip, c3.kurDoviz, c3.kurAlisKuru]).toEqual([false, null, null]);
});

test('geçersiz kur takibi reddedilir', async () => {
  expect((await post(A.owner, { kurTakip: true, kurDoviz: 'GBP', kurAlisKuru: 40 })).status()).toBe(400);
  expect((await post(A.owner, { kurTakip: true, kurDoviz: 'USD', kurAlisKuru: -2 })).status()).toBe(400);
  const fx = await post(A.owner, { currency: 'USD', tutar: 1000, kurTakip: true, kurDoviz: 'EUR', kurAlisKuru: 1.1 });
  expect(fx.status()).toBe(400);
  expect((await fx.json()).error).toMatch(/TL/);
  // Kur yok, o gün için kayıt da yok
  expect((await post(A.owner, { kurTakip: true, kurDoviz: 'EUR', islemTarihi: '1990-01-02T12:00' })).status()).toBe(400);
});

test('kurTakip=1 listesi: tedarikçiye verilen çek de listelenir; özet döviz karşılığını verir', async () => {
  const cust = await customer(A.owner);
  const k = await (await post(A.owner, { customerId: cust.id, kurTakip: true, kurDoviz: 'USD', kurAlisKuru: 40 })).json();
  const normal = await (await post(A.owner, { customerId: cust.id })).json();

  const list = async (qs: string) => (await (await A.owner.get(`/api/cek?${qs}&all=true`)).json());
  let kur = await list('kurTakip=1');
  expect(kur.cekler.map((c: any) => c.id)).toContain(k.id);
  expect(kur.cekler.map((c: any) => c.id)).not.toContain(normal.id);
  expect(kur.cekler.every((c: any) => c.kurTakip)).toBe(true);
  const usd = kur.kurTotals.find((t: any) => t.doviz === 'USD');
  expect(usd.count).toBeGreaterThanOrEqual(1);
  expect(usd.dovizTutar).toBeGreaterThanOrEqual(2500);

  // Çekle tedarikçiye ödeme
  const sup = await (await A.owner.post('/api/suppliers', { data: { name: uniq('Tedarikçi'), currency: 'TRY' } })).json();
  const pay = await A.owner.post('/api/cek/bulk', { data: { action: 'supplier', supplierId: sup.id, date: day(0), ids: [k.id] } });
  expect(pay.status(), await pay.text()).toBe(200);

  kur = await list('kurTakip=1');
  const after = kur.cekler.find((c: any) => c.id === k.id);
  expect(after?.durum).toBe('TEDARIKCI_VERILDI');
  expect([after.kurDoviz, after.kurAlisKuru]).toEqual(['USD', 40]);
  const portfoy = await list('durum=PORTFOY');
  expect(portfoy.cekler.map((c: any) => c.id)).not.toContain(k.id);
  const verilen = await list('durum=TEDARIKCI_VERILDI');
  expect(verilen.cekler.find((c: any) => c.id === k.id)?.kurTakip).toBe(true);

  // Başka firma görmez
  const other = await (await B.owner.get('/api/cek?kurTakip=1&all=true')).json();
  expect(other.cekler.map((c: any) => c.id)).not.toContain(k.id);
});

test('düzenleme: kur takibi eklenir, kur değişir, kaldırılınca alanlar temizlenir; başka firma 404', async () => {
  const cust = await customer(A.owner);
  const c = await (await post(A.owner, { customerId: cust.id })).json();
  const put = (owner: APIRequestContext, data: any) => owner.put(`/api/cek/${c.id}`, { data });

  let r = await put(A.owner, { kurTakip: true, kurDoviz: 'EUR', kurAlisKuru: '45,5' });
  expect(r.status(), await r.text()).toBe(200);
  let s = await prisma.cek.findUnique({ where: { id: c.id } });
  expect([s!.kurTakip, s!.kurDoviz, s!.kurAlisKuru]).toEqual([true, 'EUR', 45.5]);

  // Kur boş, döviz aynı: mevcut kur korunur
  r = await put(A.owner, { kurTakip: true, kurDoviz: 'EUR', kurAlisKuru: null, aciklama: 'not' });
  expect(r.status(), await r.text()).toBe(200);
  expect((await prisma.cek.findUnique({ where: { id: c.id } }))!.kurAlisKuru).toBe(45.5);

  expect((await put(B.owner, { kurTakip: false })).status()).toBe(404);

  r = await put(A.owner, { kurTakip: false });
  expect(r.status(), await r.text()).toBe(200);
  s = await prisma.cek.findUnique({ where: { id: c.id } });
  expect([s!.kurTakip, s!.kurDoviz, s!.kurAlisKuru]).toEqual([false, null, null]);

  // Dövize çevrilen çekte kur takibi kalkar
  await put(A.owner, { kurTakip: true, kurDoviz: 'USD', kurAlisKuru: 40 });
  r = await put(A.owner, { currency: 'USD', tutar: 2500 });
  expect(r.status(), await r.text()).toBe(200);
  s = await prisma.cek.findUnique({ where: { id: c.id } });
  expect(s!.kurTakip).toBe(false);
});
