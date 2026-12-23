import { test, expect, type Page } from '@playwright/test';
import { prisma, createCompany, cleanup, PASSWORD } from '../../security/helpers';

// G-80e: koli satırı, sayımlı beden stoğu ve tekrarlayan satışın ekranları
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

test('koliyle satış: satırda koli, stokta adet; düzenlemede koli olarak açılır', async ({ page }) => {
  await firm(page, 'koli', 'TRADE_SERVICE');
  const c = await post(page, '/api/customers', { name: 'Bakkal', currency: 'TRY' });
  const p = await post(page, '/api/products', { name: 'Çorap', unit: 'adet', unitPrice: 15, currency: 'TRY', stock: 50, packUnit: 'koli', packSize: 12, sized: true, sizes: ['S', 'M'] });
  await page.goto(`/products/${p.id}`);
  await page.getByTestId('size-count-open').click();
  await page.getByLabel('Sayım S').fill('20');
  await page.getByLabel('Sayım M').fill('30');
  await page.getByTestId('size-count-save').click();
  await expect(page.getByTestId('size-stock-M')).toHaveText('30');

  await page.goto(`/invoices/new?customerId=${c.id}`);
  await page.getByPlaceholder(/ara/i).first().fill('Çorap');
  await page.getByTestId('doc-search-results').getByRole('option').first().click();
  await page.getByRole('button', { name: 'Düzenle', exact: true }).first().click();
  const d = page.getByRole('dialog');
  await d.getByText('Beden dağılımı yaz').click();
  await expect(d.getByTestId('line-size-stock-S')).toHaveText('20 var');
  await d.getByText('Beden dağılımı yaz').click();
  await d.getByTestId('line-pack').getByText('koli').click();
  await d.locator('input[inputmode=decimal]').first().fill('2');
  await expect(d.getByTestId('line-pack-base')).toContainText('= 24 adet');
  await d.getByRole('button', { name: 'Güncelle' }).click();
  await expect(page.getByTestId('line-price-0')).toHaveValue('180');
  await page.getByRole('button', { name: 'Satışı Kaydet' }).click();
  await expect(page.getByTestId('invoice-more')).toBeVisible();
  await expect(page.getByText('= 24 adet')).toBeVisible();
  expect((await prisma.product.findUniqueOrThrow({ where: { id: p.id } })).stock).toBe(26);
  const id = page.url().match(/invoices\/(\w+)/)![1];
  await page.goto(`/invoices/${id}/edit`);
  await expect(page.getByTestId('line-qty-0')).toHaveValue('2');
  await expect(page.getByTestId('line-pack-text').first()).toHaveText('= 24 adet');
});

test('tekrarlayan satış: satıştan oluşturulur, günü gelince tek satış kesilir', async ({ page }) => {
  const f = await firm(page, 'tekrar', 'TRADE_SERVICE');
  const c = await post(page, '/api/customers', { name: 'Ofis', currency: 'TRY' });
  const p = await post(page, '/api/products', { name: 'Bakım', unit: 'ay', unitPrice: 1000, currency: 'TRY', trackStock: false });
  const s = await post(page, '/api/invoices', { customerId: c.id, vatRate: 20, items: [{ productId: p.id, description: 'Bakım', quantity: 1, unitPrice: 1000 }] });
  await page.goto(`/invoices/${s.id}`);
  await page.getByTestId('invoice-more').click();
  await page.getByTestId('invoice-to-recurring').click();
  await expect(page.locator('#rec-name')).toHaveValue('Bakım');
  await page.locator('#doc-date').fill(new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 10));
  await page.getByRole('button', { name: 'Kaydet', exact: true }).click();
  const run = page.getByTestId('recurring-run');
  await expect(run).toBeVisible();
  await page.goto('/dashboard');
  await page.getByTestId('recurring-due').click();
  await run.evaluate((el: HTMLElement) => { el.click(); el.click(); });
  await expect(page.getByTestId('recurring-done')).toContainText('1.200,00 TRY');
  await expect(page.getByTestId('recurring-row')).toContainText('Sürüyor');
  await expect(page.locator('main').getByRole('alert')).toHaveCount(0);
  expect(await prisma.invoice.count({ where: { companyId: f.companyId } })).toBe(2);
});

test('taban üreticisinde yeni seçenekler görünmez', async ({ page }) => {
  await firm(page, 'taban', 'SOLE_MANUFACTURER');
  const p = await post(page, '/api/products', { name: 'Taban', unit: 'çift', unitPrice: 5, currency: 'USD' });
  await page.goto(`/products/${p.id}`);
  await expect(page.getByTestId('product-stock')).toBeVisible();
  await expect(page.getByTestId('size-stock')).toHaveCount(0);
  await page.goto('/invoices');
  await expect(page.getByTestId('tab-proforma')).toBeVisible();
  await expect(page.getByTestId('tab-recurring')).toHaveCount(0);
});
