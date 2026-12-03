import { test, expect, Page } from '@playwright/test';

// G-27 PR-2: hızlı sipariş girişi.
// A-1 ürün kartında renkler, A-3 son siparişi kopyala, A-4 çok kalem, A-5 ürün arama, A-7 yarım form,
// A-8 kayıttan sonra kısa yollar, D-1 numara kartları ve aralık doldurma, D-3 altta sabit kaydet.

async function fixtures(page: Page) {
  const RUN = `${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}`;
  const post = async (url: string, data: any) => {
    const r = await page.request.post(url, { data });
    expect(r.ok(), `${url} ${await r.text()}`).toBeTruthy();
    return r.json();
  };
  const customer = await post('/api/customers', { name: `Hızlı Sipariş ${RUN}`, currency: 'TRY' });
  const product = await post('/api/products', {
    name: `Hızlı Taban ${RUN}`, code: `HS${RUN}`, unitPrice: 10, currency: 'TRY', unit: 'çift',
    sizes: ['38', '39', '40', '41'], colors: ['Siyah', ' siyah ', 'Beyaz'],
  });
  return { RUN, customer, product };
}

async function pick(page: Page, tid: string, text: string) {
  await page.getByTestId(`${tid}-search`).fill(text);
  await page.getByTestId(`${tid}-opt`).filter({ hasText: text }).first().click();
  await expect(page.getByTestId(`${tid}-chosen`)).toContainText(text);
}

test('ürün kartında renkler kaydedilir ve görünür', async ({ page }) => {
  const { product } = await fixtures(page);
  expect(product.colors).toEqual(['Siyah', 'Beyaz']);
  const r = await page.request.put(`/api/products/${product.id}`, { data: { ...product, colors: ['Taba', '', 'Taba', 'Lacivert'], shore: '65' } });
  expect(r.ok()).toBeTruthy();
  const p = await (await page.request.get(`/api/products/${product.id}`)).json();
  expect(p.colors).toEqual(['Taba', 'Lacivert']);
  expect(p.renk).toBe('Taba, Lacivert');
  expect(p.shore).toBe('65');
  await page.goto(`/products/${product.id}`);
  await expect(page.getByTestId('product-colors')).toContainText('Lacivert');
});

test('telefondan gelen sipariş: arayarak seç, renge dokun, aralığı doldur, iki renk, kaydet', async ({ page }) => {
  const { RUN, customer, product } = await fixtures(page);
  await page.addInitScript(() => { try { localStorage.removeItem('order-draft-v1'); } catch {} });
  await page.goto('/orders/new');
  await expect(page.getByTestId('order-missing')).toHaveText('Eksik: müşteri, ürün, numara adetleri');

  await pick(page, 'order-customer', customer.name);
  await pick(page, 'order-product-0', `HS${RUN}`);
  // A-1: ürün kartındaki renkler düğme olarak gelir
  await page.getByTestId('order-color-0-Siyah').click();
  await expect(page.getByTestId('order-color-0-Siyah')).toHaveAttribute('aria-pressed', 'true');
  // "38 ile 40 arası her numaradan 20"
  await page.getByTestId('order-fill-from-0').selectOption('38');
  await page.getByTestId('order-fill-to-0').selectOption('40');
  await page.getByTestId('order-fill-n-0').fill('20');
  await page.getByTestId('order-fill-0').click();
  await expect(page.getByTestId('order-size-0-39')).toHaveValue('20');
  await expect(page.getByTestId('order-size-0-41')).toHaveValue('');
  await page.getByTestId('order-plus-0-41').click();
  await expect(page.getByTestId('order-total')).toHaveText('61 çift');

  // A-4: aynı ürün başka renk
  await page.getByTestId('order-add-line').click();
  await expect(page.getByTestId('order-product-1-chosen')).toContainText(`HS${RUN}`);
  await page.getByTestId('order-color-1-Beyaz').click();
  await expect(page.getByTestId('order-missing')).toContainText('numara adetleri');
  await page.getByTestId('order-size-1-38').fill('5');
  await expect(page.getByTestId('order-total')).toHaveText('66 çift');
  await expect(page.getByTestId('order-missing')).toHaveCount(0);

  await page.getByRole('button', { name: 'Siparişi Oluştur' }).click();
  // A-8: kayıttan sonra sipariş sayfası ve kısa yollar
  await expect(page).toHaveURL(/\/orders\/[^/]+\?yeni=1$/);
  await expect(page.getByTestId('order-saved')).toContainText('Sipariş kaydedildi');
  const id = new URL(page.url()).pathname.split('/').pop()!;
  const o = await (await page.request.get(`/api/orders/${id}`)).json();
  expect(o.totalQuantity).toBe(66);
  expect(o.orderItems.map((i: any) => i.color)).toEqual(['Siyah', 'Beyaz']);
  expect(o.orderItems[0].sizeDistribution).toEqual({ '38': 20, '39': 20, '40': 20, '41': 1 });
  await page.getByTestId('order-saved-print').click();
  await expect(page.getByRole('heading', { name: 'Üretim Çıktısı' })).toBeVisible();
  await page.keyboard.press('Escape');
  await page.goto(`/orders/${id}?yeni=1`);
  await page.getByTestId('order-saved-new').click();
  await expect(page).toHaveURL(/\/orders\/new$/);

  // A-3: aynı müşteride son sipariş tek dokunuşla gelir; taslak kaydedildiği için silinmiş olmalı
  await expect(page.getByTestId('order-draft')).toHaveCount(0);
  await pick(page, 'order-customer', customer.name);
  await expect(page.getByTestId('order-last')).toContainText(`HS${RUN}`);
  await page.getByTestId('order-copy-last').click();
  await expect(page.getByTestId('order-total')).toHaveText('66 çift');
  await expect(page.getByTestId('order-color-1-Beyaz')).toHaveAttribute('aria-pressed', 'true');
  expect(product.id).toBeTruthy();
});

test('yarım kalan sipariş sorulur, devam edilir ya da silinir', async ({ page }) => {
  const { RUN, customer } = await fixtures(page);
  await page.goto('/orders/new');
  await page.evaluate("localStorage.removeItem('order-draft-v1')");
  await page.reload();
  await pick(page, 'order-customer', customer.name);
  await pick(page, 'order-product-0', `HS${RUN}`);
  await page.getByTestId('order-size-0-40').fill('12');
  await expect.poll(() => page.evaluate("localStorage.getItem('order-draft-v1') || ''")).toContain('"40":"12"');

  await page.reload();
  await expect(page.getByTestId('order-draft')).toContainText(customer.name);
  await page.getByTestId('order-draft-resume').click();
  await expect(page.getByTestId('order-customer-chosen')).toContainText(customer.name);
  await expect(page.getByTestId('order-size-0-40')).toHaveValue('12');

  await page.reload();
  await page.getByTestId('order-draft-drop').click();
  await expect(page.getByTestId('order-draft')).toHaveCount(0);
  await expect(page.getByTestId('order-customer-search')).toBeVisible();
  await page.reload();
  await expect(page.getByTestId('order-draft')).toHaveCount(0);
});

test('telefonda kaydet düğmesi hep görünür, numara kartları sığar', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, storageState: 'tests/.auth/user.json' });
  const page = await ctx.newPage();
  const { RUN, customer } = await fixtures(page);
  await page.goto('/orders/new');
  await pick(page, 'order-customer', customer.name);
  await pick(page, 'order-product-0', `HS${RUN}`);
  await page.getByTestId('order-plus-0-38').tap();
  await expect(page.getByTestId('order-size-0-38')).toHaveValue('1');
  await expect(page.getByRole('button', { name: 'Siparişi Oluştur' })).toBeInViewport();
  const overflow = await page.evaluate('document.documentElement.scrollWidth - window.innerWidth');
  expect(overflow).toBeLessThanOrEqual(0);
  await ctx.close();
});
