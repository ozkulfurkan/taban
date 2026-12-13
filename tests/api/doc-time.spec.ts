import { test, expect, APIRequestContext } from '@playwright/test';
import { prisma, RUN, createCompany, cleanup } from '../security/helpers';

// G-20: satış, alış ve tahsilat yalnız gün gönderildiğinde de 00:00'a düşmez; gün korunur; düzenlemede saat kalır.
let A: { companyId: string; owner: APIRequestContext };
const ist = (d: Date | string) => new Date(new Date(d).getTime() + 3 * 3600_000);
const dayOf = (d: Date | string) => ist(d).toISOString().slice(0, 10);
const timeOf = (d: Date | string) => ist(d).toISOString().slice(11, 16);

test.beforeAll(async () => { A = await createCompany('saat'); });
test.afterAll(async () => { await cleanup(); });

test('satış, alış ve tahsilat: gün korunur, saat 00:00 değil', async () => {
  const c = (await prisma.customer.create({ data: { companyId: A.companyId, name: `Saat ${RUN}`, currency: 'TRY' } })).id;
  const s = (await prisma.supplier.create({ data: { companyId: A.companyId, name: `Saat T ${RUN}`, currency: 'TRY' } })).id;
  const m = (await prisma.material.create({ data: { companyId: A.companyId, name: `Saat M ${RUN}`, pricePerKg: 1 } })).id;
  const past = '2026-03-15';

  const inv = await A.owner.post('/api/invoices', { data: { customerId: c, vatRate: 0, date: past, items: [{ description: 'Taban', quantity: 1, unitPrice: 10 }] } });
  expect(inv.ok(), await inv.text()).toBeTruthy();
  const invDate = (await prisma.invoice.findUnique({ where: { id: (await inv.json()).id } }))!.date;
  expect(dayOf(invDate)).toBe(past);
  expect(timeOf(invDate)).not.toBe('00:00');

  const pur = await A.owner.post('/api/purchases', { data: { supplierId: s, date: past, items: [{ materialId: m, qty: 1, unitPrice: 1 }] } });
  expect(pur.ok(), await pur.text()).toBeTruthy();
  const purchase = await pur.json();
  const purDate = (await prisma.purchase.findUnique({ where: { id: purchase.id } }))!.date;
  expect(dayOf(purDate)).toBe(past);
  expect(timeOf(purDate)).not.toBe('00:00');

  const pay = await A.owner.post('/api/payments', { data: { customerId: c, amount: 5, currency: 'TRY', type: 'RECEIVED', method: 'Nakit', date: past } });
  expect(pay.ok(), await pay.text()).toBeTruthy();
  const payment = await prisma.payment.findFirst({ where: { companyId: A.companyId, customerId: c }, orderBy: { createdAt: 'desc' } });
  expect(dayOf(payment!.date)).toBe(past);
  expect(timeOf(payment!.date)).not.toBe('00:00');

  // Düzenleme: gün değişir, saat korunur
  const before = timeOf(payment!.date);
  const put = await A.owner.put(`/api/payments/${payment!.id}`, { data: { date: '2026-03-20' } });
  expect(put.ok(), await put.text()).toBeTruthy();
  const after = (await prisma.payment.findUnique({ where: { id: payment!.id } }))!.date;
  expect(dayOf(after)).toBe('2026-03-20');
  expect(timeOf(after)).toBe(before);

  const putP = await A.owner.put(`/api/purchases/${purchase.id}`, { data: { date: '2026-03-21' } });
  expect(putP.ok(), await putP.text()).toBeTruthy();
  const pAfter = (await prisma.purchase.findUnique({ where: { id: purchase.id } }))!.date;
  expect(dayOf(pAfter)).toBe('2026-03-21');
  expect(timeOf(pAfter)).toBe(timeOf(purDate));
});
