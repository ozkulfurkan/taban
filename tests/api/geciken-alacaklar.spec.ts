import { test, expect } from '@playwright/test';
import { prisma, createCompany, createUser, loggedIn, cleanup } from '../security/helpers';

// G-85: geciken alacaklar. Kalanların toplamı müşteri listesindeki bakiyeye eşittir; vadesiz satış gecikmiş sayılmaz.
test.afterAll(async () => { await cleanup(); });
const day = (n: number) => new Date(Date.now() + n * 86_400_000 + 3 * 3_600_000).toISOString().slice(0, 10);

test('kısmi tahsilat, iade, çek, borç fişi, açılış bakiyesi ve döviz; firma ve yetki ayrımı', async () => {
  const a = await createCompany('gecik'), b = await createCompany('gecik-b');
  const post = async (url: string, data: any, api = a.owner) => { const r = await api.post(url, { data }); expect(r.ok(), await r.text()).toBeTruthy(); return r.json(); };
  const cust = (name: string, currency = 'TRY') => post('/api/customers', { name, currency });
  const sale = (customerId: string, n: number, date: number, due: number | null, extra: any = {}) =>
    post('/api/invoices', { customerId, vatRate: 0, date: day(date), dueDate: due === null ? null : day(due), items: [{ description: 'Kalem', quantity: 1, unitPrice: n }], ...extra });
  const pay = (customerId: string, amount: number, extra: any = {}) => post('/api/payments', { customerId, amount, date: day(0), method: 'Nakit', ...extra });

  const c1 = await cust('Kısmi'), c2 = await cust('Dolar', 'USD'), c3 = await cust('Vadesiz'), c4 = await cust('Kapanan'), c5 = await cust('Fişli');
  const s1 = await sale(c1.id, 1000, -90, -60), s2 = await sale(c1.id, 500, -40, -10), s3 = await sale(c1.id, 200, -5, 25);
  await pay(c1.id, 650);
  await sale(c1.id, 100.5, -1, null, { isReturn: true });
  await post('/api/cek', { lineNo: `G${Date.now()}`, customerId: c1.id, borclu: 'X', cekSahibi: 'X', islem: 'Müşteriden Alınan Çek Kaydı', islemTarihi: day(0), vadesi: day(60), tutar: 99.5, currency: 'TRY' });
  await sale(c2.id, 300, -30, -3);
  await sale(c3.id, 80, -20, null);
  await sale(c4.id, 70, -20, -10); await pay(c4.id, 90);
  await pay(c5.id, 40, { method: 'Borç Fişi', notes: `Vade:${day(-7)} | devir` });
  await pay(c5.id, 60, { method: 'Bakiye Düzeltme', notes: '+ | açılış' });

  const r = await (await a.owner.get('/api/overdue')).json();
  const by = Object.fromEntries(r.customers.map((c: any) => [c.name, c]));
  // 1000 − 650 − 100,50 − 99,50 = 150 kalır (ilk satış); diğerleri tam açık
  expect(by['Kısmi']).toMatchObject({ balance: 850, overdue: 650, oldestLate: 60, noDue: 0 });
  expect(by['Kısmi'].docs.map((d: any) => [d.id, d.remaining, d.lateDays])).toEqual([[s1.id, 150, 60], [s2.id, 500, 10], [s3.id, 200, -25]]);
  expect(by['Dolar']).toMatchObject({ currency: 'USD', overdue: 300, oldestLate: 3 });
  expect(by['Vadesiz']).toMatchObject({ overdue: 0, noDue: 80, oldestOpen: 20 });
  expect(by['Kapanan']).toBeUndefined();
  expect(by['Fişli']).toMatchObject({ balance: 100, overdue: 40, oldestLate: 7, noDue: 60 });
  expect(r.totals).toEqual([{ currency: 'TRY', overdue: 690, noDue: 140, balance: 1030 }, { currency: 'USD', overdue: 300, noDue: 0, balance: 300 }]);
  // Müşteri listesiyle aynı bakiye; kalanların toplamı bakiye
  const list = (await (await a.owner.get('/api/customers')).json()).customers;
  for (const c of r.customers) {
    expect(c.balance).toBe(list.find((x: any) => x.id === c.id).balance);
    expect(c.docs.reduce((s: number, d: any) => s + Math.round(d.remaining * 100), 0)).toBe(Math.round(c.balance * 100));
  }

  // Başka firma hiçbirini görmez; Müşteriler izni olmayan göremez, görüntüleyici görür; oturumsuz 401
  expect((await (await b.owner.get('/api/overdue')).json()).customers).toEqual([]);
  const [noPerm, viewer] = [await loggedIn(await createUser(a.companyId, 'gecik-ed', 'EDITOR', ['invoices'])), await loggedIn(await createUser(a.companyId, 'gecik-iz', 'VIEWER', ['customers']))];
  expect((await noPerm.get('/api/overdue')).status()).toBe(403);
  expect((await viewer.get('/api/overdue')).status()).toBe(200);
  await noPerm.dispose(); await viewer.dispose();
  // Listeyi açmak ekstre linki oluşturmaz
  expect(await prisma.statementShareLink.count({ where: { companyId: a.companyId } })).toBe(0);
});
