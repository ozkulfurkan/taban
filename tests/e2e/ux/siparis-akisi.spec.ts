import { test, expect, Page, Locator } from '@playwright/test';

// G-27 PR-3: sipariş sayfasında durum çizgisi ve tek dokunuşla sonraki adım (F-1/E-3), firma içi siparişte onay kartı yok (E-2),
// tek "Sevk et" yolu (B-2), sevkiyat silme (B-5), "Eksik kapandı" (B-7), aynı fişe diğer açık siparişler (B-8).

// Aynı düğmeye bir saniye içinde ikinci basış Chromium'da düşüyor; kısa beklenir
async function press(page: Page, l: Locator) { await page.waitForTimeout(1500); await l.click(); }

async function fixtures(page: Page, n = 1) {
  const RUN = `${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}`;
  const post = async (url: string, data: any) => {
    const r = await page.request.post(url, { data });
    expect(r.ok(), `${url} ${await r.text()}`).toBeTruthy();
    return r.json();
  };
  const customer = await post('/api/customers', { name: `Akış ${RUN}`, currency: 'TRY' });
  const product = await post('/api/products', { name: `Akış Taban ${RUN}`, code: `AK${RUN}`, unitPrice: 10, currency: 'TRY', unit: 'çift', sizes: ['38', '39', '40'] });
  const orders = [];
  for (let i = 0; i < n; i++) {
    orders.push(await post('/api/orders', { customerId: customer.id, productId: product.id, productCode: `AK${RUN}`, color: 'Siyah', sizeDistribution: { '38': 20, '39': 20, '40': 20 } }));
  }
  return { customer, product, orders };
}
const ship38 = (page: Page, id: string) => page.request.put(`/api/orders/${id}`, { data: { shipment: { mode: 'new', shipmentDate: new Date().toISOString().slice(0, 10), final: false, post: false, items: [{ index: 0, sizes: { '38': 20 } }] } } });
const getOrder = async (page: Page, id: string) => (await page.request.get(`/api/orders/${id}`)).json();

test('durum çizgisi: firma içi sipariş onaylı açılır, Üretime al → Hazır → Sevk et', async ({ page }) => {
  const { orders: [o] } = await fixtures(page);
  expect(o.confirmedAt).toBeTruthy();
  await page.goto(`/orders/${o.id}`);
  await expect(page.getByTestId('order-confirm-card')).toHaveCount(0);
  await expect(page.getByTestId('tl-received')).toHaveAttribute('data-state', 'current');
  await expect(page.getByTestId('order-next')).toHaveText(/Üretime al/);
  await page.getByTestId('order-next').click();
  await expect(page.getByTestId('tl-prod')).toHaveAttribute('data-state', 'current');
  await expect(page.getByTestId('order-next')).toHaveText(/Hazır/);
  await press(page, page.getByTestId('order-next'));
  await expect(page.getByTestId('tl-ready')).toHaveAttribute('data-state', 'current');
  await expect(page.getByTestId('order-next-ship')).toHaveAttribute('href', `/sevkiyat/yeni?orderId=${o.id}`);
  expect((await getOrder(page, o.id)).status).toBe('READY_FOR_SHIPMENT');
  // Tek "Sevk et" yolu; sayfa içi form yalnız "Hızlı kayıt"
  await expect(page.getByTestId('order-dispatch')).toHaveText(/Sevk et/);
  await expect(page.getByTestId('ship-open')).toHaveText(/Hızlı kayıt/);
  // Elle durum değişikliği kapalı bölümde
  await expect(page.getByTestId('status-details')).not.toHaveAttribute('open', '');
});

test('kısmi sevk çizgide görünür, yanlış sevkiyat silinir ve kalan geri gelir', async ({ page }) => {
  const { orders: [o] } = await fixtures(page);
  const sr = await ship38(page, o.id); expect(sr.ok(), await sr.text()).toBeTruthy();
  await page.goto(`/orders/${o.id}`);
  await expect(page.getByTestId('tl-ship')).toHaveAttribute('data-state', 'partial');
  await expect(page.getByTestId('tl-ship-sub')).toHaveText('Kısmi · 20 çift / 60 çift');
  await page.getByTestId('shipment-delete-0').click();
  await expect(page.getByText('Bu sevkiyat silinsin mi?')).toBeVisible();
  await page.getByRole('button', { name: 'Tamam' }).click();
  await expect(page.getByTestId('order-notice')).toContainText('silindi');
  await expect(page.getByText('Henüz sevkiyat yok.')).toBeVisible();
  const after = await getOrder(page, o.id);
  expect(after.shipments ?? []).toHaveLength(0);
});

test('kalanı kapatılan sipariş "Eksik kapandı" görünür; sevkiyatı silinince yeniden açılır', async ({ page }) => {
  const { orders: [o] } = await fixtures(page);
  const sr = await ship38(page, o.id); expect(sr.ok(), await sr.text()).toBeTruthy();
  expect((await page.request.post(`/api/orders/${o.id}/close-remaining`, { data: {} })).ok()).toBeTruthy();
  await page.goto(`/orders/${o.id}`);
  await expect(page.getByTestId('short-closed')).toHaveText('Eksik kapandı');
  await expect(page.getByTestId('tl-ship')).toContainText('Eksik kapandı');
  await expect(page.getByTestId('tl-ship-sub')).toHaveText('Eksik kapandı · 20 çift / 60 çift');
  const list = await (await page.request.get('/api/orders?status=SHIPPED')).json();
  expect(list.find((x: any) => x.id === o.id)?.remainingQty).toBe(40);

  const sh = (await getOrder(page, o.id)).shipments[0];
  const del = await page.request.delete(`/api/orders/${o.id}/shipments/${sh.id}`);
  expect(del.ok(), await del.text()).toBeTruthy();
  const after = await getOrder(page, o.id);
  expect(after.status).toBe('READY_FOR_SHIPMENT');
  // Başka firmanın / olmayan sevkiyat
  expect((await page.request.delete(`/api/orders/${o.id}/shipments/yok`)).status()).toBe(404);
});

test('sevk fişinde aynı müşterinin diğer açık siparişi tek dokunuşla eklenir', async ({ page }) => {
  const { orders: [a, b] } = await fixtures(page, 2);
  await page.goto(`/sevkiyat/yeni?orderId=${a.id}`);
  await expect(page.getByTestId('sv-others')).toContainText(b.orderNo);
  await expect(page.getByTestId(`sv-add-order-${b.orderNo}`)).toBeVisible();
  await page.getByTestId('sv-add-others').click();
  await expect(page.getByTestId('sv-others')).toHaveCount(0);
  const rows = page.getByTestId('sv-row');
  await expect(rows).toHaveCount(2);
  for (const r of await rows.all()) await expect(r.locator('input[type=checkbox]')).toBeChecked();
});
