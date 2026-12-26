import { test, expect } from '@playwright/test';

// G-84: "+ Yeni" (üst çubuk) ve kaydedildi kutusunda WhatsApp / Yazdır.
const RUN = Date.now().toString(36);
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('whats_new_v20260510', '1');
    (window as any).__opened = [];
    window.open = ((u: string) => { (window as any).__opened.push(u); return null; }) as any;
  });
});
const opened = (page: any) => page.evaluate('window.__opened') as Promise<string[]>;

test('+ Yeni: her sayfadan satış, müşteri, ürün; tahsilat müşteriyi sorup penceresini açar', async ({ page }) => {
  const c = await (await page.request.post('/api/customers', { data: { name: `Yeni Düğme ${RUN}`, currency: 'TRY', phone: '0532 111 22 33' } })).json();
  await page.goto('/cek-portfolyo');
  await page.getByTestId('quick-new').click();
  await page.getByTestId('quick-new-customer').click();
  await expect(page).toHaveURL(/\/customers\/new/);
  await page.getByTestId('quick-new').click();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('menu')).toHaveCount(0);
  await page.getByTestId('quick-new').click();
  await page.getByTestId('quick-new-product').click();
  await expect(page).toHaveURL(/\/products\/new/);
  await page.getByTestId('quick-new').click();
  await page.getByTestId('quick-new-sale').click();
  await expect(page).toHaveURL(/\/invoices\/new/);

  for (const [btn, text] of [['quick-collect-cash', /Tahsilat/], ['quick-collect-cek', /Çek Kaydı/]] as const) {
    await page.goto('/accounts');
    await page.getByTestId('quick-new').click();
    await page.getByTestId('quick-new-collection').click();
    await page.getByTestId('quick-collect-customer-search').fill(`Yeni Düğme ${RUN}`);
    await page.getByTestId('quick-collect-customer-search').press('Enter');
    await page.getByTestId(btn).click();
    // İşaret adresten kalkar: sayfa yenilenince pencere yeniden açılmaz
    await expect(page).toHaveURL(new RegExp(`/customers/${c.id}$`));
    await expect(page.getByTestId('quick-collect')).toHaveCount(0);
    await expect(page.locator('.fixed.inset-0').filter({ hasText: text })).toBeVisible();
    await page.reload();
    await expect(page.getByTestId('tahsilat-al')).toBeVisible();
    await expect(page.locator('.fixed.inset-0')).toHaveCount(0);
  }
});

test('kaydedildi kutusu: WhatsApp sohbeti hazır metinle açılır, PDF iner; Yazdır PDF açar', async ({ page }) => {
  const c = await (await page.request.post('/api/customers', { data: { name: `Gönder ${RUN}`, currency: 'TRY', phone: '0532 111 22 33' } })).json();
  const s = await (await page.request.post('/api/suppliers', { data: { name: `Tedarik ${RUN}`, currency: 'TRY', phone: '0533 111 22 33' } })).json();
  const items = [{ description: 'Kargo', quantity: 2, unitPrice: 50 }];
  const post = async (u: string, data: any) => { const r = await page.request.post(u, { data }); expect(r.ok(), await r.text()).toBeTruthy(); return r.json(); };
  const inv = await post('/api/invoices', { customerId: c.id, currency: 'TRY', vatRate: 20, items });
  const pf = await post('/api/proformas', { customerId: c.id, currency: 'TRY', date: '2026-12-24', vatRate: 0, language: 'tr', items });
  const pu = await post('/api/purchases', { supplierId: s.id, currency: 'TRY', total: 75, date: '2026-12-24' });
  for (const [url, box, api, phone, text] of [
    [`/invoices/${inv.id}`, 'invoice-saved', `/api/invoices/${inv.id}/pdf`, '905321112233', `${inv.invoiceNo} numaralı satış belgeniz: 120,00 TRY`],
    [`/invoices/proforma/${pf.id}`, 'proforma-saved', `/api/proformas/${pf.id}/pdf?lang=tr`, '905321112233', 'proforma faturanız: 100,00 TRY'],
    [`/purchases/${pu.id}`, 'purchase-saved', `/api/purchases/${pu.id}/pdf`, '905331112233', '75,00 TRY'],
  ] as const) {
    await page.goto(`${url}?yeni=1`);
    const strip = page.getByTestId(box);
    await strip.getByTestId('saved-print').click();
    const file = page.waitForEvent('download');
    await strip.getByTestId('saved-whatsapp').click();
    expect((await file).suggestedFilename()).toMatch(/^[A-Za-z0-9._-]+\.pdf$/);
    await expect(strip.getByTestId('saved-whatsapp-note')).toContainText('indirildi');
    const o = await opened(page);
    expect(o[0]).toBe(api);
    expect(o[1]).toContain(`https://wa.me/${phone}?text=`);
    expect(decodeURIComponent(o[1])).toContain(text);
    await page.reload();
    await expect(page.getByTestId(box)).toHaveCount(0);
  }
});

test('telefon: menü ve müşteri seçimi ekrana sığar', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/dashboard');
  await page.getByTestId('quick-new').click();
  const menu = (await page.getByRole('menu').boundingBox())!;
  expect(menu.x).toBeGreaterThanOrEqual(0);
  expect(menu.x + menu.width).toBeLessThanOrEqual(390);
  await page.getByTestId('quick-new-collection').click();
  await page.getByTestId('quick-collect-customer-search').click();
  await expect(page.getByRole('listbox')).toBeInViewport({ ratio: 0.9 });
});
