import { test, expect, Page } from '@playwright/test';

// G-27 PR-1: yanlış sevke karşı önlemler.
// B-1 boş numara kutusu gönderilmez, B-4 kaydetmeden önce özet, B-3 cariye işlenmeyecekse uyarı,
// B-6 eksi yazılamaz / çok fazla uyarısı, E-1 düğme adları, A-5/A-6 yeni siparişte ürün zorunlu ve eksik uyarısı.

// Aynı düğmeye bir saniye içinde ikinci kez basılınca Chromium bunu çift tıklama sayıp sentetik tıklamayı düşürüyor;
// aynı düğmeye ikinci basıştan önce kısa beklenir.
async function press(page: Page, l: ReturnType<Page['getByTestId']>) {
  await page.waitForTimeout(1500);
  await l.click();
}

async function fixtures(page: Page) {
  const RUN = `${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}`;
  const post = async (url: string, data: any) => {
    const r = await page.request.post(url, { data });
    expect(r.ok(), `${url} ${await r.text()}`).toBeTruthy();
    return r.json();
  };
  const customer = await post('/api/customers', { name: `Sevk Güven ${RUN}`, currency: 'TRY' });
  const product = await post('/api/products', { name: `Güven Taban ${RUN}`, code: `SG${RUN}`, unitPrice: 10, currency: 'TRY', unit: 'çift', sizes: ['38', '39', '40'] });
  const order = await post('/api/orders', { customerId: customer.id, productId: product.id, productCode: `SG${RUN}`, color: 'Siyah', sizeDistribution: { '38': 20, '39': 20, '40': 20 } });
  return { customer, product, order };
}

test('sipariş sayfasında boş numara gitmez, özet onaylanınca kaydedilir', async ({ page }) => {
  const { order } = await fixtures(page);
  await page.goto(`/orders/${order.id}`);
  await page.getByTestId('ship-open').click();
  // Hiçbir şey yazılmadan bu sevkiyat 0
  await expect(page.getByTestId('ship-sizes-total-0')).toHaveText(/^0/);
  await page.getByTestId('ship-size-0-38').fill('20');
  await page.getByTestId('ship-size-0-39').pressSequentially('-20');
  await expect(page.getByTestId('ship-size-0-39')).toHaveValue('20');
  await expect(page.getByTestId('ship-sizes-total-0')).toHaveText(/^40/);
  // Durum ve sevkiyat düğmeleri ayrı adlı
  await expect(page.getByRole('button', { name: 'Durumu kaydet' })).toBeVisible();
  await page.getByRole('button', { name: 'Sevkiyatı kaydet' }).click();

  const dlg = page.getByTestId('ship-confirm');
  await expect(dlg).toBeVisible();
  await expect(dlg).toContainText('Siyah');
  await expect(page.getByTestId('ship-confirm-lines')).toContainText('38 no: 20');
  await expect(page.getByTestId('ship-confirm-lines')).not.toContainText('40 no');
  await expect(page.getByTestId('ship-confirm-total')).toHaveText('Toplam 40 çift');
  await expect(page.getByTestId('ship-confirm-left')).toContainText('20 çift');
  // Geri: hiçbir şey kaydedilmez
  await page.getByTestId('ship-confirm-back').click();
  await expect(dlg).toHaveCount(0);
  let o = await (await page.request.get(`/api/orders/${order.id}`)).json();
  expect(o.shipments ?? []).toHaveLength(0);

  await press(page, page.getByRole('button', { name: 'Sevkiyatı kaydet' }));
  await page.getByTestId('ship-confirm-yes').click();
  await expect(page.getByTestId('ship-confirm')).toHaveCount(0);
  await expect.poll(async () => ((await (await page.request.get(`/api/orders/${order.id}`)).json()).shipments ?? []).length).toBe(1);
  o = await (await page.request.get(`/api/orders/${order.id}`)).json();
  const sent = o.shipments[0].items[0].sentSizes;
  expect(sent['38']).toBe(20);
  expect(sent['39']).toBe(20);
  expect(sent['40'] ?? 0).toBe(0);
  expect(o.status).not.toBe('SHIPPED');
});

test('sevk fişinde Kalanın hepsi, cari uyarısı, çok fazla uyarısı ve özet', async ({ page }) => {
  const { order } = await fixtures(page);
  await page.goto(`/sevkiyat/yeni?orderId=${order.id}`);
  const pre = `sv-size-${order.orderNo}-0`;
  await expect(page.getByTestId(`${pre}-38`)).toHaveValue('');
  await expect(page.getByTestId('sv-qty').first()).toHaveValue('0');
  await page.getByTestId(`${pre}-all`).click();
  await expect(page.getByTestId('sv-qty').first()).toHaveValue('60');
  await page.getByTestId(`${pre}-clear`).click();
  await expect(page.getByTestId('sv-qty').first()).toHaveValue('0');

  // Boş fişte özet açılmaz, ne yapılacağı söylenir
  await page.getByTestId('sv-save').click();
  await expect(page.getByRole('alert').filter({ hasText: 'Kalanın hepsi' })).toBeVisible();
  await expect(page.getByTestId('ship-confirm')).toHaveCount(0);

  await page.getByTestId(`${pre}-40`).fill('200');
  await expect(page.getByTestId('sv-too-much')).toBeVisible();
  await expect(page.getByTestId(`${pre}-40-big`)).toBeVisible();
  await page.getByTestId(`${pre}-40`).fill('5');
  await expect(page.getByTestId('sv-too-much')).toHaveCount(0);

  const postBox = page.getByTestId('sv-post');
  if (await postBox.isChecked()) await postBox.uncheck();
  await expect(page.getByTestId('sv-nopost')).toBeVisible();
  await press(page, page.getByTestId('sv-save'));
  await expect(page.getByTestId('ship-confirm')).toBeVisible();
  await expect(page.getByTestId('ship-confirm-nopost')).toBeVisible();
  await expect(page.getByTestId('ship-confirm-total')).toHaveText('Toplam 5 çift');
  await expect(page.getByTestId('ship-confirm-left')).toContainText('55 çift');
  await page.getByTestId('ship-confirm-back').click();
  await expect(page.getByTestId('ship-confirm')).toHaveCount(0);
});

test('yeni siparişte ürün zorunlu ve eksikler yazılır', async ({ page }) => {
  await page.goto('/orders/new');
  await expect(page.locator('form select').first().locator('option')).not.toHaveCount(1);
  const save = page.getByRole('button', { name: 'Siparişi Oluştur' });
  await expect(page.getByTestId('order-missing')).toHaveText('Eksik: müşteri, ürün, numara adetleri');
  await expect(save).toBeDisabled();
  await page.locator('form select').first().selectOption({ index: 1 });
  await expect(page.getByTestId('order-missing')).toHaveText('Eksik: ürün, numara adetleri');
  await expect(save).toBeDisabled();
});
