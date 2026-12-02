import { test, expect, APIRequestContext } from '@playwright/test';
import { prisma, RUN, createCompany, cleanup } from '../security/helpers';

// G-26: sevk fişi kalemi siparişin rengini taşır (elle değiştirilebilir); satışa asorti (numara × çift) yazılır.
let A: { companyId: string; owner: APIRequestContext };
let cust: string; let pA: string; let pB: string;

test.beforeAll(async () => {
  A = await createCompany('renk-a');
  cust = (await prisma.customer.create({ data: { companyId: A.companyId, name: `Renk Müşteri ${RUN}`, currency: 'TRY' } })).id;
  pA = (await prisma.product.create({ data: { companyId: A.companyId, name: `Renk Taban ${RUN}`, code: 'RA', unitPrice: 10, unit: 'çift', stock: 1000, sizes: ['40', '41'] } })).id;
  pB = (await prisma.product.create({ data: { companyId: A.companyId, name: `Renk Terlik ${RUN}`, code: 'RB', unitPrice: 5, unit: 'çift', stock: 1000, sizes: ['38', '39'] } })).id;
});
test.afterAll(cleanup);

let n = 0;
const invoiceOf = async (id: string) => (await A.owner.get(`/api/invoices/${id}`)).json();

test('tekli sipariş: sevkiyattan fiş siparişin rengini taşır, satışa asorti ve renk yazılır', async () => {
  const id = (await prisma.soleOrder.create({ data: {
    companyId: A.companyId, customerId: cust, productId: pA, productCode: 'RA', unit: 'çift', color: 'Siyah',
    orderNo: `RN-${++n}-${RUN}`, sizeDistribution: { '40': 50, '41': 50 }, totalQuantity: 100, status: 'IN_PRODUCTION',
  } })).id;
  const r = await A.owner.put(`/api/orders/${id}`, { data: { shipment: { shipmentDate: new Date().toISOString(), mode: 'new', final: false, post: true, items: [{ index: 0, sizes: { '40': 25, '41': 15 } }] } } });
  expect(r.status(), await r.text()).toBe(200);
  const sh = (await prisma.orderShipment.findFirstOrThrow({ where: { orderId: id } }));
  const d = await prisma.dispatch.findUniqueOrThrow({ where: { id: sh.dispatchId! } });
  expect((d.lines as any[])[0]).toMatchObject({ color: 'Siyah', sizes: { '40': 25, '41': 15 } });
  const inv = await invoiceOf(sh.invoiceId!);
  expect(inv.items[0].sizes).toEqual({ '40': 25, '41': 15 });
  expect(inv.items[0].description).toContain('Siyah');
});

test('paket sipariş: her kalem kendi rengi; elle girilen renk siparişinkini ezer', async () => {
  const id = (await prisma.soleOrder.create({ data: {
    companyId: A.companyId, customerId: cust, unit: 'çift', orderNo: `RN-${++n}-${RUN}`, totalQuantity: 40, status: 'IN_PRODUCTION', sizeDistribution: {},
    orderItems: [
      { productId: pA, productCode: 'RA', productName: 'Taban', unit: 'çift', color: 'Kırmızı', sizeDistribution: { '40': 10, '41': 10 }, totalQuantity: 20 },
      { productId: pB, productCode: 'RB', productName: 'Terlik', unit: 'çift', color: 'Mavi', sizeDistribution: { '38': 10, '39': 10 }, totalQuantity: 20 },
    ],
  } })).id;
  const open = await (await A.owner.get(`/api/dispatches/open-lines?customerId=${cust}`)).json();
  const lines = open.orders.find((o: any) => o.orderId === id).lines;
  expect(lines.map((l: any) => l.color)).toEqual(['Kırmızı', 'Mavi']);

  const r = await A.owner.post('/api/dispatches', { data: { customerId: cust, post: true, lines: [
    { orderId: id, orderLineIndex: 0, name: 'x', qty: 20, sizes: { '40': 10, '41': 10 } },
    { orderId: id, orderLineIndex: 1, name: 'y', qty: 20, sizes: { '38': 10, '39': 10 }, color: 'Lacivert' },
  ] } });
  expect(r.status(), await r.text()).toBe(201);
  const d = await r.json();
  const saved = await prisma.dispatch.findUniqueOrThrow({ where: { id: d.id } });
  expect((saved.lines as any[]).map(l => l.color)).toEqual(['Kırmızı', 'Lacivert']);
  // Fatura: asorti her kalemde; düzenlemede korunur, miktar değişince düşer
  const inv = await invoiceOf(saved.invoiceId!);
  inv.items.sort((a: any, b: any) => b.unitPrice - a.unitPrice); // Taban 10 TL, Terlik 5 TL
  expect(inv.items.map((i: any) => i.sizes)).toEqual([{ '40': 10, '41': 10 }, { '38': 10, '39': 10 }]);
  const items = inv.items.map((i: any) => ({ productId: i.productId, description: i.description, quantity: i.quantity, unitPrice: i.unitPrice, sizes: i.sizes }));
  items[1].quantity = 25;
  const put = await A.owner.put(`/api/invoices/${inv.id}`, { data: { customerId: cust, vatRate: inv.vatRate, items } });
  expect(put.status(), await put.text()).toBe(200);
  const after = await prisma.invoiceItem.findMany({ where: { invoiceId: inv.id }, orderBy: { unitPrice: 'desc' } });
  expect(after.map(i => i.sizes)).toEqual([{ '40': 10, '41': 10 }, null]);
});

test('eski satış (asorti kaydı yok): numaralar işlendiği sevk fişinden gösterilir', async () => {
  const id = (await prisma.soleOrder.create({ data: {
    companyId: A.companyId, customerId: cust, productId: pA, productCode: 'RA', unit: 'çift',
    orderNo: `RN-${++n}-${RUN}`, sizeDistribution: { '40': 10, '41': 10 }, totalQuantity: 20, status: 'IN_PRODUCTION',
  } })).id;
  const r = await A.owner.put(`/api/orders/${id}`, { data: { shipment: { shipmentDate: new Date().toISOString(), mode: 'new', final: false, post: true, items: [{ index: 0, sizes: { '40': 5, '41': 5 } }] } } });
  expect(r.status(), await r.text()).toBe(200);
  const sh = await prisma.orderShipment.findFirstOrThrow({ where: { orderId: id } });
  await prisma.$executeRawUnsafe(`UPDATE "InvoiceItem" SET "sizes" = NULL WHERE "invoiceId" = $1`, sh.invoiceId);
  const inv = await invoiceOf(sh.invoiceId!);
  expect(inv.items[0].sizes).toEqual({ '40': 5, '41': 5 });
});
