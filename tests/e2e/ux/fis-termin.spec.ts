import { test, expect, Page } from '@playwright/test';

// G-27 PR-4: sevk fişinde büyük toplam ve isteğe bağlı "Siparişte kalan" (C-1), yazdırmadan önce önizleme ve "Bir kopya daha" (C-2),
// listede termin renkleri ve "Bugün sevk edilecekler" (F-2).

async function fixtures(page: Page, termin?: string) {
  const RUN = `${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}`;
  const post = async (url: string, data: any) => {
    const r = await page.request.post(url, { data });
    expect(r.ok(), `${url} ${await r.text()}`).toBeTruthy();
    return r.json();
  };
  const customer = await post('/api/customers', { name: `Fiş ${RUN}`, currency: 'TRY' });
  const product = await post('/api/products', { name: `Fiş Taban ${RUN}`, code: `FT${RUN}`, unitPrice: 10, currency: 'TRY', unit: 'çift', sizes: ['38', '39', '40'] });
  const order = await post('/api/orders', {
    customerId: customer.id, productId: product.id, productCode: `FT${RUN}`, color: 'Siyah',
    sizeDistribution: { '38': 20, '39': 20, '40': 20 }, ...(termin ? { requestedDeliveryDate: termin } : {}),
  });
  return { customer, product, order };
}
const trDay = (add = 0) => new Date(Date.now() + 3 * 3600e3 + add * 86400e3).toISOString().slice(0, 10);

test('sevk fişi: toplam ve kalan görünür, önizlemede yazdırılır, bir kopya daha', async ({ page }) => {
  const { order } = await fixtures(page);
  const r = await page.request.put(`/api/orders/${order.id}`, { data: { shipment: { mode: 'new', shipmentDate: trDay(), final: false, post: false, items: [{ index: 0, sizes: { '38': 20, '39': 20 } }] } } });
  expect(r.ok(), await r.text()).toBeTruthy();
  const o = await (await page.request.get(`/api/orders/${order.id}`)).json();
  const dispatchId = o.shipments[0].dispatchId;
  expect(dispatchId).toBeTruthy();
  const d = await (await page.request.get(`/api/dispatches/${dispatchId}`)).json();
  expect(d.left).toEqual([expect.objectContaining({ orderNo: order.orderNo, qty: 20, sizes: { '40': 20 }, closed: false })]);

  // Yeni kaydedilmiş gibi açılınca önizleme kendiliğinden gelir
  await page.addInitScript(() => { (window as any).print = () => {}; });
  await page.goto(`/sevkiyat/${dispatchId}?yeni=1&yazdir=1`);
  await expect(page.getByTestId('dispatch-preview')).toBeVisible();
  const srcdoc = await page.getByTestId('dispatch-preview-frame').getAttribute('srcdoc');
  expect(srcdoc).toContain('TOPLAM: 40 çift');
  // Kalan adetler varsayılan olarak basılmaz; kutu işaretlenirse basılır
  expect(srcdoc).not.toContain('Siparişte kalan');
  await expect(page.getByTestId('dispatch-preview-left')).not.toBeChecked();
  await page.getByTestId('dispatch-preview-left').check();
  await expect.poll(() => page.getByTestId('dispatch-preview-frame').getAttribute('srcdoc'))
    .toContain(`Siparişte kalan: ${order.orderNo}: 20 çift (40 no: 20)`);
  await page.getByTestId('dispatch-preview-print').click();
  await expect(page.getByTestId('dispatch-preview-copies')).toContainText('1 kopya yazdırıldı');
  await expect(page.getByTestId('dispatch-preview-print')).toHaveText(/Bir kopya daha yazdır/);
  await page.getByTestId('dispatch-preview-close').click();
  await expect(page.getByTestId('dispatch-preview')).toHaveCount(0);
  await expect(page).toHaveURL(new RegExp(`/sevkiyat/${dispatchId}$`));
  // Sayfada da toplam ve kalan
  await expect(page.getByTestId('sv-total-qty')).toHaveText('Toplam 40 çift');
  await expect(page.getByTestId('sv-left')).toContainText('40 no: 20');
  // Yazdır düğmesi önizlemeyi açar
  await page.getByTestId('sv-print').click();
  await expect(page.getByTestId('dispatch-preview')).toBeVisible();
});

test('yazdırma ayarı: "Fişte kalan adetleri göster" varsayılan kapalı, açılınca önizlemede seçili gelir', async ({ page }) => {
  const before = await (await page.request.get('/api/print-settings')).json();
  expect(before.showLeft).toBe(false);
  const { order } = await fixtures(page);
  const r = await page.request.put(`/api/orders/${order.id}`, { data: { shipment: { mode: 'new', shipmentDate: trDay(), final: false, post: false, items: [{ index: 0, sizes: { '38': 20 } }] } } });
  expect(r.ok(), await r.text()).toBeTruthy();
  const dispatchId = (await (await page.request.get(`/api/orders/${order.id}`)).json()).shipments[0].dispatchId;
  await page.goto('/settings/yazdirma');
  await expect(page.getByTestId('ps-left')).not.toBeChecked();
  try {
    await page.getByTestId('ps-left').check();
    await page.getByTestId('ps-save').click();
    await expect.poll(async () => (await (await page.request.get('/api/print-settings')).json()).showLeft).toBe(true);
    await page.addInitScript(() => { (window as any).print = () => {}; });
    await page.goto(`/sevkiyat/${dispatchId}?yazdir=1`);
    await expect(page.getByTestId('dispatch-preview-left')).toBeChecked();
    expect(await page.getByTestId('dispatch-preview-frame').getAttribute('srcdoc')).toContain('Siparişte kalan');
  } finally {
    await page.request.put('/api/print-settings', { data: { ...before, showLeft: false } });
  }
});

test('listede bugünkü termin turuncu, 2 gün içindeki uyarılı; üstte Bugün sevk edilecekler', async ({ page }) => {
  const { order: today } = await fixtures(page, trDay());
  const { order: soon } = await fixtures(page, trDay(2));
  const { order: later } = await fixtures(page, trDay(10));
  await page.goto('/orders');
  await expect(page.getByTestId('orders-due-today')).toBeVisible();
  await expect(page.getByTestId(`due-today-${today.id}`)).toContainText('Bugün');
  await expect(page.getByTestId(`due-today-${soon.id}`)).toHaveCount(0);
  await expect(page.getByTestId(`order-row-${today.id}`)).toHaveAttribute('data-due', 'today');
  await expect(page.getByTestId(`order-row-${soon.id}`)).toHaveAttribute('data-due', 'soon');
  await expect(page.getByTestId(`order-due-${soon.id}`)).toHaveText('2 gün içinde');
  await expect(page.getByTestId(`order-row-${later.id}`)).not.toHaveAttribute('data-due', /.+/);
});
