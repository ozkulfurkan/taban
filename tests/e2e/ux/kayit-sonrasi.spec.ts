import { test, expect, type Page } from '@playwright/test';
import { prisma, createCompany, createPortalCustomer, cleanup, PASSWORD } from '../../security/helpers';

// G-79a: kayıttan sonra kaydın kendi detay sayfası açılır; reddedilen kayıtta neden ekranda yazar.

test.afterAll(async () => { await cleanup(); });

const RUN0 = Date.now().toString(36);
let n = 0;
const run = () => `${RUN0}${n++}`;

async function post(page: Page, url: string, data: any) {
  const r = await page.request.post(url, { data });
  expect(r.ok(), `${url} ${await r.text()}`).toBeTruthy();
  return r.json();
}

async function addLine(page: Page, text: string, qty: string) {
  await expect(page.getByText('USD', { exact: true }).first()).toBeVisible();
  await page.getByRole('textbox', { name: /arayın/ }).fill(text);
  await page.getByRole('listbox').getByRole('option').first().click();
  await page.getByTestId('line-qty-0').fill(qty);
}

test('satış: detay açılır, kutu bir kez çıkar, geri düğmesi boş forma dönmez', async ({ page }) => {
  const R = run();
  const c = await post(page, '/api/customers', { name: `Kayıt Müşteri ${R}`, currency: 'USD' });
  await post(page, '/api/products', { name: `Kayıt Ürün ${R}`, code: `KU${R}`, unitPrice: 5, currency: 'USD', stock: 100 });

  await page.goto(`/customers/${c.id}`);
  await page.getByRole('link', { name: /Yeni Satış/ }).first().click();
  await expect(page).toHaveURL(/\/invoices\/new\?customerId=/);
  await addLine(page, `KU${R}`, '3');
  // Çift tıklama ikinci satış açmaz
  await page.getByRole('button', { name: 'Satışı Kaydet' }).evaluate((el: HTMLElement) => { el.click(); el.click(); });

  await expect(page).toHaveURL(/\/invoices\/(?!new)[^/?]+$/);
  const strip = page.getByTestId('invoice-saved');
  await expect(strip).toContainText('Satış kaydedildi.');
  await expect(page.getByTestId('invoice-saved-new')).toHaveAttribute('href', `/invoices/new?customerId=${c.id}`);
  await expect(page.getByTestId('detail-header').getByRole('link', { name: `Kayıt Müşteri ${R}` })).toHaveAttribute('href', `/customers/${c.id}`);
  expect(await (await page.request.get(`/api/invoices?customerId=${c.id}`)).json()).toHaveLength(1);

  await page.reload();
  await expect(page.getByTestId('invoice-more')).toBeVisible();
  await expect(strip).toHaveCount(0);
  await page.goBack();
  await expect(page).toHaveURL(new RegExp(`/customers/${c.id}$`));
});

test('müşteri iadesi, alış ve tedarikçi iadesi kendi detayını açar', async ({ page }) => {
  const R = run();
  const c = await post(page, '/api/customers', { name: `İade Müşteri ${R}`, currency: 'USD' });
  const s = await post(page, '/api/suppliers', { name: `Alış Tedarikçi ${R}`, currency: 'USD' });
  await post(page, '/api/products', { name: `İade Ürün ${R}`, code: `IU${R}`, unitPrice: 5, currency: 'USD', stock: 100 });

  await page.goto(`/invoices/return?customerId=${c.id}`);
  await addLine(page, `IU${R}`, '1');
  await page.getByRole('button', { name: /İadeyi Kaydet|İade.*Kaydet/ }).click();
  await expect(page).toHaveURL(/\/invoices\/(?!return)[^/?]+$/);
  await expect(page.getByTestId('invoice-saved')).toContainText('İade kaydedildi.');

  for (const [path, label, title] of [['new', 'Alışı Kaydet', 'Alış kaydedildi.'], ['return', 'İadeyi Kaydet', 'İade kaydedildi.']]) {
    await page.goto(`/purchases/${path}?supplierId=${s.id}`);
    await addLine(page, `IU${R}`, '2');
    await page.getByRole('button', { name: label }).click();
    await expect(page).toHaveURL(/\/purchases\/(?!new|return)[^/?]+$/);
    await expect(page.getByTestId('purchase-saved')).toContainText(title);
    await expect(page.getByTestId('detail-header').getByRole('link', { name: `Alış Tedarikçi ${R}` })).toHaveAttribute('href', `/suppliers/${s.id}`);
  }
});

test('müşteri, tedarikçi, hammadde, personel ve fasoncu kaydı detay sayfasını açar', async ({ page }) => {
  const R = run();
  for (const kind of ['customers', 'suppliers']) {
    await page.goto(`/${kind}/new`);
    await page.locator('form input[required]').first().fill(`Yeni ${kind} ${R}`);
    await page.getByRole('button', { name: 'Kaydet' }).click();
    await expect(page).toHaveURL(new RegExp(`/${kind}/(?!new)[^/?]+$`));
    await expect(page.getByText(`Yeni ${kind} ${R}`).first()).toBeVisible();
  }

  await page.goto('/materials');
  await page.getByRole('button', { name: 'Yeni Hammadde' }).first().click();
  await page.locator('#mat-name').fill(`Yeni Hammadde ${R}`);
  await page.locator('#mat-price').fill('3');
  await page.getByRole('dialog').getByRole('button', { name: 'Kaydet' }).click();
  await expect(page).toHaveURL(/\/materials\/[^/?]+$/);
  await expect(page.getByText(`Yeni Hammadde ${R}`).first()).toBeVisible();

  await page.goto('/personnel');
  await page.getByRole('button', { name: /Personel Ekle|Yeni Personel/ }).first().click();
  await page.locator('form input').nth(0).fill(`Yeni Personel ${R}`);
  await page.getByPlaceholder('Üretim').fill('Üretim');
  await page.getByPlaceholder('Operatör').fill('Usta');
  await page.getByPlaceholder('25000').fill('30000');
  await page.getByRole('button', { name: 'Kaydet' }).click();
  await expect(page).toHaveURL(/\/personnel\/[^/?]+$/);
  await expect(page.getByText(`Yeni Personel ${R}`).first()).toBeVisible();

  await page.goto('/subcontractors');
  await page.getByRole('button', { name: /Yeni Fasoncu|Fasoncu Ekle/ }).first().click();
  await page.getByPlaceholder('örn: ABC Üretim Ltd.').fill(`Yeni Fasoncu ${R}`);
  await page.getByRole('button', { name: 'Oluştur' }).click();
  await expect(page).toHaveURL(/\/subcontractors\/[^/?]+$/);
  await expect(page.getByText(`Yeni Fasoncu ${R}`).first()).toBeVisible();
});

test('fason siparişi ve portal kataloğundan verilen sipariş kendi detayını açar', async ({ page, browser, baseURL }) => {
  const R = run();
  const sub = await post(page, '/api/subcontractors', { name: `Fason ${R}` });
  await page.goto(`/subcontractor-orders/new?subcontractorId=${sub.id}`);
  await expect(page.locator('select').first()).toHaveValue(sub.id);
  await page.getByRole('button', { name: 'Sonraki' }).click();
  await page.locator('input').filter({ visible: true }).first().fill('12');
  for (let i = 0; i < 2; i++) await page.getByRole('button', { name: 'Sonraki' }).click();
  await page.getByRole('button', { name: 'Siparişi Oluştur' }).click();
  await expect(page).toHaveURL(/\/subcontractor-orders\/(?!new)[^/?]+$/);
  await expect(page.getByText(/FAS-\d{4}-/).first()).toBeVisible();

  const co = await createCompany(`kayit-${R}`);
  await prisma.company.update({ where: { id: co.companyId }, data: { companyType: 'GENERAL_MANUFACTURER' } });
  const c = await prisma.customer.create({ data: { companyId: co.companyId, name: `Portal ${R}`, currency: 'TRY' } });
  const p = await prisma.product.create({ data: { companyId: co.companyId, name: `Masa ${R}`, unit: 'adet', unitPrice: 5, currency: 'TRY', portalVisible: true } });
  const mail = await createPortalCustomer(c.id, `kayit-portal-${R}`);
  const ctx = await browser.newContext({ baseURL, storageState: { cookies: [], origins: [] } });
  const portal = await ctx.newPage();
  const { csrfToken } = await (await ctx.request.get('/api/auth/csrf')).json();
  await ctx.request.post('/api/auth/callback/portal-credentials', { form: { email: mail, password: PASSWORD, csrfToken, json: 'true' } });
  await portal.goto('/portal/catalog');
  await portal.getByRole('button', { name: /Sipariş/ }).first().click();
  await portal.getByTestId(`catalog-qty-${p.id}`).fill('4');
  await portal.getByRole('button', { name: /Sepete Ekle|Ekle/ }).last().click();
  await portal.getByRole('button', { name: /Siparişleri Gönder/ }).click();
  await expect(portal).toHaveURL(/\/portal\/orders\/(?!new)[^/?]+$/);
  await expect(portal.getByText(`Masa ${R}`).first()).toBeVisible();
  await ctx.close();
});

test('reddedilen kayıtta neden görünür, yazılanlar durur', async ({ page }) => {
  const R = run();
  const reject = (url: string, message?: string) => page.route(url, route => (route.request().method() === 'POST'
    ? (message ? route.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ error: message }) }) : route.abort())
    : route.fallback()));

  await reject('**/api/products', 'Geçersiz birim');
  await page.goto('/products/new');
  await page.locator('form input').first().fill(`Red Ürün ${R}`);
  await page.getByRole('button', { name: 'Kaydet' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Geçersiz birim' })).toBeVisible();
  await expect(page.locator('form input').first()).toHaveValue(`Red Ürün ${R}`);
  await expect(page.getByRole('button', { name: 'Kaydet' })).toBeEnabled();

  await reject('**/api/materials', 'Hammadde reddedildi');
  await page.goto('/materials');
  await page.getByRole('button', { name: 'Yeni Hammadde' }).first().click();
  await page.locator('#mat-name').fill(`Red Hammadde ${R}`);
  await page.locator('#mat-price').fill('3');
  await page.getByRole('dialog').getByRole('button', { name: 'Kaydet' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Hammadde reddedildi' })).toBeVisible();
  await expect(page.locator('#mat-name')).toHaveValue(`Red Hammadde ${R}`);

  await reject('**/api/accounts', 'Hesap reddedildi');
  await page.goto('/accounts');
  await page.getByRole('button', { name: 'Yeni Hesap' }).click();
  await page.getByRole('button', { name: /^Kasa/ }).first().click();
  await page.locator('.fixed input').first().fill(`Red Kasa ${R}`);
  await page.getByRole('button', { name: 'Kaydet' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Hesap reddedildi' })).toBeVisible();

  // Bağlantı koparsa müşteri formu da susmaz
  await reject('**/api/customers');
  await page.goto('/customers/new');
  await page.locator('form input').first().fill(`Red Müşteri ${R}`);
  await page.getByRole('button', { name: 'Kaydet' }).click();
  await expect(page.getByText('Bağlantınızı kontrol edip tekrar deneyin.')).toBeVisible();
});
