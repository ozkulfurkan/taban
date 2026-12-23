import { test, expect, type Page } from '@playwright/test';
import { prisma, createCompany, cleanup, PASSWORD } from '../../security/helpers';

// G-80a: ilk adımlar kartı, satış detayı "Diğer" menüsü, yeni üründe beden, raporlar, telefonda kartlar.
test.use({ storageState: { cookies: [], origins: [] } });
test.afterAll(async () => { await cleanup(); });
const RUN = Date.now().toString(36);

async function firm(page: Page, name: string, companyType: 'GENERAL_MANUFACTURER' | 'TRADE_SERVICE' | 'SOLE_MANUFACTURER') {
  const f = await createCompany(`${name}-${RUN}`);
  await prisma.company.update({ where: { id: f.companyId }, data: { companyType } });
  const user = await prisma.user.findFirstOrThrow({ where: { companyId: f.companyId } });
  await page.addInitScript("localStorage.setItem('whats_new_v20260510','1')");
  const { csrfToken } = await (await page.request.get('/api/auth/csrf')).json();
  await page.request.post('/api/auth/callback/credentials', { form: { email: user.email, password: PASSWORD, csrfToken, json: 'true' } });
  return f;
}
const post = async (page: Page, url: string, data: any) => {
  const r = await page.request.post(url, { data });
  expect(r.ok(), `${url} ${await r.text()}`).toBeTruthy();
  return r.json();
};

test('ilk adımlar: boş firmada çıkar, yapılan adım işaretlenir, bitince kaybolur; gizlenebilir', async ({ page }) => {
  await firm(page, 'ilk', 'TRADE_SERVICE');
  await page.goto('/dashboard');
  const card = page.getByTestId('first-steps');
  await expect(card).toContainText('0 / 4 tamamlandı');
  const c = await post(page, '/api/customers', { name: 'Bakkal', currency: 'TRY' });
  await page.reload();
  await expect(page.getByTestId('first-step-customer')).toHaveAttribute('data-done', 'true');
  await page.getByTestId('first-steps-hide').click();
  await page.reload();
  await expect(page.getByText('Finansal Özet')).toBeVisible();
  await expect(card).toHaveCount(0);
  await page.evaluate("Object.keys(localStorage).filter(k => k.startsWith('first_steps')).forEach(k => localStorage.removeItem(k))");
  const p = await post(page, '/api/products', { name: 'Zeytin', unit: 'kg', unitPrice: 10, currency: 'TRY' });
  await post(page, '/api/invoices', { customerId: c.id, items: [{ productId: p.id, description: 'Zeytin', quantity: 1, unitPrice: 10 }] });
  await page.reload();
  await expect(page.getByText('Finansal Özet')).toBeVisible();
  await expect(card).toHaveCount(0);
});

test('satış detayı: üç düğme ve "Diğer"; kopyala, e-posta ve iptal menüde', async ({ page }) => {
  await firm(page, 'detay', 'TRADE_SERVICE');
  const c = await post(page, '/api/customers', { name: 'Market', currency: 'TRY' });
  const inv = await post(page, '/api/invoices', { customerId: c.id, items: [{ description: 'Kargo', quantity: 1, unitPrice: 10 }] });
  await page.goto(`/invoices/${inv.id}`);
  await expect(page.getByTestId('invoice-collect')).toBeVisible();
  await expect(page.getByTestId('invoice-delete')).toHaveCount(0);
  await page.getByTestId('invoice-more').click();
  for (const id of ['invoice-edit', 'invoice-email', 'invoice-copy-same', 'invoice-copy-other', 'invoice-to-proforma', 'invoice-delete']) await expect(page.getByTestId(id)).toBeVisible();
  await page.getByTestId('invoice-email').click();
  await expect(page.getByTestId('doc-email-noaddr')).toBeVisible();
  await page.getByRole('button', { name: 'Vazgeç' }).click();
  await page.getByTestId('invoice-more').click();
  await page.getByTestId('invoice-copy-same').click();
  await expect(page).toHaveURL(new RegExp(`/invoices/new\\?copyFrom=${inv.id}`));
});

test('yeni üründe beden yazılır; raporda hazır olmayanlar altta; hammaddede son birim önerilir', async ({ page }) => {
  await firm(page, 'urun', 'GENERAL_MANUFACTURER');
  await page.goto('/products/new');
  await page.getByPlaceholder(/^ör\. /).first().fill('Gömlek');
  await expect(page.getByTestId('size-list')).toHaveCount(0);
  await page.getByTestId('product-sized').check();
  await page.getByTestId('size-list-input').fill('S,M');
  await page.getByTestId('size-list-input').press('Enter');
  await page.getByTestId('size-list-input').fill('L'); // Ekle'ye basılmadan Kaydet
  await page.getByRole('button', { name: 'Kaydet' }).click();
  await page.waitForURL(/\/products\/(?!new)/);
  const id = page.url().match(/products\/([^?]+)/)![1];
  expect((await prisma.product.findUniqueOrThrow({ where: { id } })).sizes).toEqual(['S', 'M', 'L']);

  await page.goto('/raporlar');
  await expect(page.getByTestId('report-list').locator('li')).toHaveCount(2);
  await expect(page.getByTestId('report-soon')).toBeVisible();

  await post(page, '/api/materials', { name: 'Kumaş', unit: 'metre', pricePerKg: 5, currency: 'TRY' });
  await page.goto('/materials');
  await expect(page.getByText('Kumaş')).toBeVisible();
  await page.locator('main button', { hasText: /Ekle|Yeni/ }).first().click();
  await expect(page.locator('#mat-unit')).toHaveValue('metre');
});

test('telefonda hammadde ekstresi ve personel kart görünümünde, yana taşma yok', async ({ page }) => {
  await firm(page, 'tel', 'GENERAL_MANUFACTURER');
  await page.setViewportSize({ width: 390, height: 844 });
  const s = await post(page, '/api/suppliers', { name: 'Uzun Adlı Kumaş Tedarikçisi Sanayi ve Ticaret Limited Şirketi', currency: 'TRY' });
  const m = await post(page, '/api/materials', { name: 'Kumaş', unit: 'metre', pricePerKg: 5, currency: 'TRY' });
  await post(page, '/api/purchases', { supplierId: s.id, currency: 'TRY', items: [{ materialId: m.id, qty: 12.5, unitPrice: 5 }] });
  await page.goto(`/materials/${m.id}`);
  await expect(page.getByTestId('ekstre-cards')).toContainText('+12,50 metre');
  expect(await page.evaluate('document.documentElement.scrollWidth - innerWidth')).toBeLessThanOrEqual(0);
  await post(page, '/api/personnel', { name: 'Deneme Usta', salary: 30000, currency: 'TRY', department: 'Üretim', role: 'Dikiş' });
  await page.goto('/personnel');
  await expect(page.getByTestId('personnel-cards')).toContainText('Deneme Usta');
  expect(await page.evaluate('document.documentElement.scrollWidth - innerWidth')).toBeLessThanOrEqual(0);
});
