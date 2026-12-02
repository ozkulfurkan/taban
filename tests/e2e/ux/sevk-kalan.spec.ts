import { test, expect } from '@playwright/test';

// Sevkiyat kartında "Kalan" bu sevkiyattan sonra kalan miktardır; listede Kalan sütunu azalır
test('kısmi sevk sonrası kartta ve listede kalan 450 çift', async ({ page }) => {
  const RUN = Date.now().toString(36);
  const post = async (url: string, data: any) => {
    const r = await page.request.post(url, { data });
    expect(r.ok(), `${url} ${await r.text()}`).toBeTruthy();
    return r.json();
  };
  const customer = await post('/api/customers', { name: `Kalan Müşteri ${RUN}`, currency: 'TRY' });
  const product = await post('/api/products', { name: `Kalan Taban ${RUN}`, code: `KT${RUN}`, unitPrice: 10, currency: 'TRY', unit: 'çift', sizes: ['38', '39', '40', '41', '42'] });
  const order = await post('/api/orders', {
    customerId: customer.id, productId: product.id, productCode: `KT${RUN}`,
    sizeDistribution: { '38': 100, '39': 100, '40': 100, '41': 100, '42': 100 },
  });
  const r = await page.request.put(`/api/orders/${order.id}`, { data: { shipment: {
    shipmentDate: new Date().toISOString(), mode: 'new', final: false,
    items: [{ index: 0, sizes: { '38': 10, '39': 10, '40': 10, '41': 10, '42': 10 } }],
  } } });
  expect(r.ok(), await r.text()).toBeTruthy();

  await page.goto(`/orders/${order.id}`);
  await expect(page.getByTestId('shipment-left').first()).toHaveText(/^450/);

  await page.goto('/orders');
  await page.locator('select').first().selectOption({ label: `Kalan Müşteri ${RUN}` });
  const cell = page.getByTestId('order-remaining').filter({ hasText: '450' });
  for (const tab of ['Bekliyor', 'Üretimde', 'Hazır']) {
    await page.getByRole('button', { name: tab, exact: true }).click();
    if (await cell.first().isVisible({ timeout: 3000 }).catch(() => false)) break;
  }
  await expect(cell.first()).toContainText('çift');
});
