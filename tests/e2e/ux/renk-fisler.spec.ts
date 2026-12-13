import { test, expect, Page } from '@playwright/test';

// Siparişe ve sevkiyata girilen renkler üretim fişine (sipariş sayfası → Üretim Çıktısı) ve sevk fişine basılır.

async function fixtures(page: Page) {
  const RUN = `${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}`;
  const post = async (url: string, data: any) => {
    const r = await page.request.post(url, { data });
    expect(r.ok(), `${url} ${await r.text()}`).toBeTruthy();
    return r.json();
  };
  const customer = await post('/api/customers', { name: `Renk Fiş ${RUN}`, currency: 'TRY' });
  const product = await post('/api/products', {
    name: `Renk Taban ${RUN}`, code: `RF${RUN}`, unitPrice: 10, currency: 'TRY', unit: 'çift', sizes: ['38', '39', '40'], colors: ['Siyah', 'Beyaz'],
  });
  return { RUN, customer, product };
}

async function pick(page: Page, tid: string, text: string) {
  await page.getByTestId(`${tid}-search`).fill(text);
  await page.getByTestId(`${tid}-opt`).filter({ hasText: text }).first().click();
  await expect(page.getByTestId(`${tid}-chosen`)).toContainText(text);
}

/** Yeni sipariş ekranından renk düğmeleriyle sipariş girer; her kalem: [renk, 38 adedi] */
async function newOrder(page: Page, f: Awaited<ReturnType<typeof fixtures>>, lines: Array<[string, number]>) {
  await page.addInitScript(() => { try { localStorage.removeItem('order-draft-v1'); } catch {} });
  await page.goto('/orders/new');
  await pick(page, 'order-customer', f.customer.name);
  await pick(page, 'order-product-0', `RF${f.RUN}`);
  for (let i = 0; i < lines.length; i++) {
    const [color, n] = lines[i];
    if (i > 0) await page.getByTestId('order-add-line').click();
    await page.getByTestId(`order-color-${i}-${color}`).click();
    await page.getByTestId(`order-size-${i}-38`).fill(String(n));
  }
  await page.getByRole('button', { name: 'Siparişi Oluştur' }).click();
  await expect(page).toHaveURL(/\/orders\/[^/]+\?yeni=1$/);
  const id = new URL(page.url()).pathname.split('/').pop()!;
  return (await (await page.request.get(`/api/orders/${id}`)).json()) as { id: string; orderNo: string };
}

async function productionSheet(page: Page, orderId: string) {
  await page.goto(`/orders/${orderId}`);
  await page.getByRole('button', { name: 'Üretim Çıktısı' }).click();
  const sheet = page.locator('#order-print-content');
  await expect(sheet).toBeVisible();
  return sheet;
}

/** Sevk fişi ekranından kalanın hepsini gönderir, kaydeder; önizlemedeki basılacak HTML'i döner */
async function dispatchAll(page: Page, order: { id: string; orderNo: string }, lineCount: number, colorEdit?: string) {
  await page.addInitScript(() => { (window as any).print = () => {}; });
  await page.goto(`/sevkiyat/yeni?orderId=${order.id}`);
  for (let i = 0; i < lineCount; i++) await page.getByTestId(`sv-size-${order.orderNo}-${i}-all`).click();
  if (colorEdit) await page.getByTestId('sv-color').first().fill(colorEdit);
  await page.getByTestId('sv-save').click();
  await page.getByTestId('ship-confirm-yes').click();
  await expect(page).toHaveURL(/\/sevkiyat\/[^/?]+\?yeni=1/);
  const frame = page.getByTestId('dispatch-preview-frame');
  await expect(frame).toBeVisible();
  const html = (await frame.getAttribute('srcdoc'))!;
  await page.getByTestId('dispatch-preview-close').click();
  return html;
}

test('tek renk: üretim fişinde Renk, sevk fişinde "Ürün · Renk"', async ({ page }) => {
  const f = await fixtures(page);
  const order = await newOrder(page, f, [['Siyah', 20]]);
  const sheet = await productionSheet(page, order.id);
  await expect(sheet.getByText('Renk', { exact: true }).locator('..')).toContainText('Siyah');

  const html = await dispatchAll(page, order, 1);
  expect(html).toContain(`Renk Taban ${f.RUN} · Siyah`);
  await expect(page.getByTestId('sv-line-color')).toHaveText(' · Siyah');
});

test('aynı ürün iki renk: üretim fişinde iki satır, sevk fişinde iki renkli satır', async ({ page }) => {
  const f = await fixtures(page);
  const order = await newOrder(page, f, [['Siyah', 20], ['Beyaz', 10]]);
  const sheet = await productionSheet(page, order.id);
  const rows = sheet.locator('table').first().locator('tbody tr');
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0)).toContainText('Siyah');
  await expect(rows.nth(0)).toContainText('38×20');
  await expect(rows.nth(1)).toContainText('Beyaz');
  await expect(rows.nth(1)).toContainText('38×10');

  const html = await dispatchAll(page, order, 2);
  expect(html).toContain(`Renk Taban ${f.RUN} · Siyah`);
  expect(html).toContain(`Renk Taban ${f.RUN} · Beyaz`);
  await expect(page.getByTestId('sv-line-color')).toHaveText([' · Siyah', ' · Beyaz']);
});

test('sevk fişinde renk değiştirilirse fişe yeni renk basılır', async ({ page }) => {
  const f = await fixtures(page);
  const order = await newOrder(page, f, [['Siyah', 20]]);
  const html = await dispatchAll(page, order, 1, 'Taba');
  expect(html).toContain(`Renk Taban ${f.RUN} · Taba`);
  expect(html).not.toContain('· Siyah');
  await expect(page.getByTestId('sv-line-color')).toHaveText(' · Taba');
});
