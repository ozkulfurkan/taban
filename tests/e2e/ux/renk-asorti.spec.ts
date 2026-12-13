import { test, expect } from '@playwright/test';

// G-26: sevk formunda Renk alanı siparişin rengiyle gelir; satış detayında asorti tablosu
test('sevk fişinde renk ve satış detayında numara/çift tablosu', async ({ page }) => {
  const RUN = Date.now().toString(36);
  const post = async (url: string, data: any) => {
    const r = await page.request.post(url, { data });
    expect(r.ok(), `${url} ${await r.text()}`).toBeTruthy();
    return r.json();
  };
  const customer = await post('/api/customers', { name: `Asorti Müşteri ${RUN}`, currency: 'TRY' });
  const product = await post('/api/products', { name: `Asorti Taban ${RUN}`, code: `AS${RUN}`, unitPrice: 10, currency: 'TRY', unit: 'çift', sizes: ['38', '39', '40'] });
  const order = await post('/api/orders', { customerId: customer.id, productId: product.id, productCode: `AS${RUN}`, color: 'Siyah', sizeDistribution: { '38': 10, '39': 10, '40': 10 } });

  // Sevk formu: renk siparişten dolu gelir, değiştirilebilir
  await page.goto(`/sevkiyat/yeni?orderId=${order.id}`);
  const color = page.getByTestId('sv-color').first();
  await expect(color).toHaveValue('Siyah');
  await color.fill('Siyah Mat');

  // Asorti: sevkiyattan işlenen satış detayında
  const r = await page.request.put(`/api/orders/${order.id}`, { data: { shipment: { shipmentDate: new Date().toISOString(), mode: 'new', final: false, post: true, items: [{ index: 0, sizes: { '38': 4, '39': 5, '40': 6 } }] } } });
  expect(r.ok(), await r.text()).toBeTruthy();
  const o = await (await page.request.get(`/api/orders/${order.id}`)).json();
  const invoiceId = o.shipments[0].invoiceId;
  expect(invoiceId).toBeTruthy();
  await page.goto(`/invoices/${invoiceId}`);
  const table = page.getByTestId('invoice-sizes');
  await expect(table).toBeVisible();
  await expect(table.locator('[data-size="38"]')).toHaveText('4');
  await expect(table.locator('[data-size="40"]')).toHaveText('6');
  await expect(page.getByText(/Siyah/).first()).toBeVisible();
});
