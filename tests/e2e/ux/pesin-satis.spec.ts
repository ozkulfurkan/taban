import { test, expect, type Page } from '@playwright/test';
import { prisma, createCompany, cleanup, PASSWORD } from '../../security/helpers';

// G-80c: satış ekranında peşin tahsilat, "Kaydet ve yeni", kalemde beden dağılımı, eski Teklif adresi.
test.use({ storageState: { cookies: [], origins: [] } });
test.afterAll(async () => { await cleanup(); });
const RUN = Date.now().toString(36);

async function firm(page: Page, name: string, companyType: 'TRADE_SERVICE' | 'SOLE_MANUFACTURER' | 'GENERAL_MANUFACTURER') {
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
const pick = async (page: Page, text: string) => {
  await page.getByRole('textbox', { name: /arayın/ }).fill(text);
  await page.getByRole('listbox').getByRole('option').first().click();
};

test('peşin satış ve "Kaydet ve yeni": form boşalır, yöntem kalır, ikinci satış ayrı kaydedilir', async ({ page }) => {
  const f = await firm(page, 'kasa', 'TRADE_SERVICE');
  const c = await post(page, '/api/customers', { name: 'Peşin Müşteri', currency: 'TRY' });
  await post(page, '/api/products', { name: 'Çay', unit: 'kg', unitPrice: 100, currency: 'TRY', stock: 50 });
  const kasa = await post(page, '/api/accounts', { name: 'Merkez Kasa', type: 'Kasa', currency: 'TRY' });
  const bank = await post(page, '/api/accounts', { name: 'Banka', type: 'Banka', currency: 'TRY' });
  await page.goto('/invoices/new');
  await page.locator('#doc-party').selectOption(c.id);
  await pick(page, 'Çay');
  await page.getByTestId('collect-on').check();
  await expect(page.locator('#collect-account')).toHaveValue(kasa.id);
  await page.locator('#collect-method').selectOption('POS');
  await expect(page.locator('#collect-account')).toHaveValue(bank.id);
  await page.getByTestId('save-and-new').evaluate((el: HTMLElement) => { el.click(); el.click(); });
  await expect(page.getByTestId('sale-next-saved')).toContainText('120,00 TRY · ödemesi alındı');
  await expect(page).toHaveURL(/\/invoices\/new$/);
  await expect(page.getByTestId('line-qty-0')).toHaveCount(0);
  await expect(page.getByTestId('collect-on')).toBeChecked();
  await expect(page.locator('#collect-method')).toHaveValue('POS');
  expect(await prisma.invoice.count({ where: { companyId: f.companyId } })).toBe(1);

  await page.locator('#doc-party').selectOption(c.id);
  await pick(page, 'Çay');
  await page.getByTestId('line-qty-0').fill('2');
  await page.getByRole('button', { name: 'Satışı Kaydet' }).click();
  await expect(page).toHaveURL(/\/invoices\/(?!new)[^/?]+$/);
  const pays = await prisma.payment.findMany({ where: { companyId: f.companyId }, orderBy: { createdAt: 'asc' } });
  expect(pays.map(p => [p.amount, p.method, p.accountId])).toEqual([[120, 'POS', bank.id], [240, 'POS', bank.id]]);
  // Proformada tahsilat ve "Kaydet ve yeni" yok
  await page.goto('/invoices/new?proforma=1');
  await expect(page.locator('#pf-valid')).toBeVisible();
  await expect(page.getByTestId('cash-collection')).toHaveCount(0);
  await expect(page.getByTestId('save-and-new')).toHaveCount(0);
});

test('kalemde beden dağılımı miktarı belirler ve satışa yazılır', async ({ page }) => {
  const f = await firm(page, 'beden', 'GENERAL_MANUFACTURER');
  const c = await post(page, '/api/customers', { name: 'Mağaza', currency: 'TRY' });
  await post(page, '/api/products', { name: 'Gömlek', unit: 'adet', sized: true, sizes: ['S', 'M', 'L'], unitPrice: 100, currency: 'TRY', stock: 50 });
  await page.goto(`/invoices/new?customerId=${c.id}`);
  await expect(page.getByText('TRY', { exact: true }).first()).toBeVisible();
  await pick(page, 'Gömlek');
  await page.getByTitle('Detay (iskonto, açıklama)').first().click();
  await page.getByTestId('line-sizes').getByRole('checkbox').check();
  await page.getByLabel('Beden S').fill('2');
  await page.getByLabel('Beden L').fill('3');
  await page.getByRole('dialog').locator('button[type=submit]').click();
  await expect(page.getByTestId('line-qty-0')).toHaveValue('5');
  await expect(page.getByTestId('line-sizes-text').first()).toHaveText('S: 2 · L: 3');
  await page.getByRole('button', { name: 'Satışı Kaydet' }).click();
  await expect(page).toHaveURL(/\/invoices\/(?!new)[^/?]+/);
  const item = await prisma.invoiceItem.findFirstOrThrow({ where: { invoice: { companyId: f.companyId } } });
  expect(item).toMatchObject({ quantity: 5, sizes: { S: 2, L: 3 } });
});

test('eski Teklif adresi ve maliyet hesabı proformayı dolu açar', async ({ page }) => {
  const f = await firm(page, 'teklif', 'SOLE_MANUFACTURER');
  const c = await post(page, '/api/customers', { name: 'Teklif Müşterisi', currency: 'USD' });
  const user = await prisma.user.findFirstOrThrow({ where: { companyId: f.companyId } });
  const calc = await prisma.soleCalculation.create({ data: { companyId: f.companyId, userId: user.id, name: 'Kaucuk 42', sellingPrice: 3.45678, currency: 'USD' } });
  await page.goto(`/quotes/new?customerId=${c.id}`);
  await expect(page).toHaveURL(new RegExp(`/invoices/new\\?proforma=1&customerId=${c.id}`));
  await page.goto(`/calculations/${calc.id}`);
  await page.getByRole('link', { name: 'Proforma Oluştur' }).click();
  await expect(page.getByText('Yeni Proforma')).toBeVisible();
  await expect(page.getByText('Kaucuk 42').first()).toBeVisible();
  await page.locator('#doc-party').selectOption(c.id);
  await page.getByRole('button', { name: 'Proformayı Kaydet' }).click();
  await expect(page).toHaveURL(/\/invoices\/proforma\/(?!new)/);
  const p = await prisma.proforma.findFirstOrThrow({ where: { companyId: f.companyId } });
  expect((p.items as any[])[0]).toMatchObject({ description: 'Kaucuk 42', unitPrice: 3.4568 });
});
