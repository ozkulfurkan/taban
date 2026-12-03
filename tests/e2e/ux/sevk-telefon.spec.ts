import { test, expect, Browser } from '@playwright/test';

// Telefonda (Chrome) sevk: kaydet düğmesi alt menünün altında kalmamalı; dokununca özet açılıp sevk kaydedilmeli.

async function phone(browser: Browser) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, storageState: 'tests/.auth/user.json' });
  const page = await ctx.newPage();
  const RUN = `${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}`;
  const post = async (url: string, data: any) => {
    const r = await page.request.post(url, { data });
    expect(r.ok(), `${url} ${await r.text()}`).toBeTruthy();
    return r.json();
  };
  const customer = await post('/api/customers', { name: `Telefon Sevk ${RUN}`, currency: 'TRY' });
  const product = await post('/api/products', { name: `Telefon Taban ${RUN}`, code: `TS${RUN}`, unitPrice: 10, currency: 'TRY', unit: 'çift', sizes: ['38', '39', '40', '41', '42'] });
  const order = await post('/api/orders', { customerId: customer.id, productId: product.id, productCode: `TS${RUN}`, color: 'Siyah', sizeDistribution: { '38': 20, '39': 20, '40': 20, '41': 20, '42': 20 } });
  return { ctx, page, order };
}

/** Düğmenin ortasındaki noktada gerçekten düğme mi var (üstüne başka bir şey binmiş mi) */
const onTop = (testId: string) =>
  `(() => { const b = document.querySelector('[data-testid="${testId}"]'); if (!b) return false; const r = b.getBoundingClientRect();
    const el = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!el && b.contains(el) && r.bottom <= innerHeight; })()`;

test('telefonda sevk fişi: Kaydet ve fişi yazdır alt menünün üstünde görünür ve çalışır', async ({ browser }) => {
  const { ctx, page, order } = await phone(browser);
  await page.addInitScript(() => { (window as any).print = () => {}; });
  await page.goto(`/sevkiyat/yeni?orderId=${order.id}`);
  const pre = `sv-size-${order.orderNo}-0`;
  await page.getByTestId(`${pre}-38`).fill('20');
  await expect(page.getByTestId('sv-save')).toBeInViewport();
  expect(await page.evaluate(onTop('sv-save'))).toBe(true);
  // Alt menü hâlâ yerinde ve kaydet çubuğunun altında
  const bar = (await page.getByTestId('sv-bar').boundingBox())!;
  const nav = (await page.getByRole('link', { name: 'Ana Sayfa' }).last().boundingBox())!;
  expect(bar.y + bar.height).toBeLessThanOrEqual(nav.y + 1);
  // Sayfanın sonundaki içerik de çubukların arkasında kalmaz
  await page.evaluate('window.scrollTo(0, document.body.scrollHeight)');
  await page.getByTestId('sv-save').tap();
  await expect(page.getByTestId('ship-confirm')).toBeVisible();
  await expect(page.getByTestId('ship-confirm-yes')).toBeInViewport();
  await page.getByTestId('ship-confirm-yes').tap();
  await expect(page).toHaveURL(/\/sevkiyat\/[^/?]+\?yeni=1/);
  await expect(page.getByTestId('dispatch-preview')).toBeVisible();
  await ctx.close();
});

test('telefonda sipariş sayfası: Sevk et düğmesi görünür ve sevk fişine götürür', async ({ browser }) => {
  const { ctx, page, order } = await phone(browser);
  await page.request.put(`/api/orders/${order.id}`, { data: { status: 'READY_FOR_SHIPMENT' } });
  await page.goto(`/orders/${order.id}`);
  const next = page.getByTestId('order-next-ship');
  await next.scrollIntoViewIfNeeded();
  expect(await page.evaluate(onTop('order-next-ship'))).toBe(true);
  await next.tap();
  await expect(page).toHaveURL(new RegExp(`/sevkiyat/yeni\\?orderId=${order.id}`));
  await expect(page.getByTestId('sv-save')).toBeInViewport();
  await ctx.close();
});
