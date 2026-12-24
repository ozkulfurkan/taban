import { test, expect, type Page } from '@playwright/test';
import { prisma, createCompany, cleanup, PASSWORD } from '../../security/helpers';

// Depolar: ek depo açılmadan hiçbir ekranda seçim yoktur; açılınca çıkar ve Ana Depo seçili gelir.

test.use({ storageState: { cookies: [], origins: [] } });
test.afterAll(async () => { await cleanup(); });

async function firm(page: Page, name: string) {
  const co = await createCompany(`depo-${name}-${Date.now().toString(36)}`);
  await prisma.company.update({ where: { id: co.companyId }, data: { companyType: 'TRADE_SERVICE' } });
  await page.addInitScript(() => localStorage.setItem('whats_new_v20260510', '1'));
  const { csrfToken } = await (await page.request.get('/api/auth/csrf')).json();
  await page.request.post('/api/auth/callback/credentials', { form: { email: co.ownerEmail, password: PASSWORD, csrfToken, json: 'true' } });
}
async function post(page: Page, url: string, data: any) {
  const r = await page.request.post(url, { data });
  expect(r.ok(), `${url} ${await r.text()}`).toBeTruthy();
  return r.json();
}

test('depo açma, taşıma ve ürün sayfasında dağılım', async ({ page }) => {
  await firm(page, 'acma');
  const p = await post(page, '/api/products', { name: 'Pirinç', unit: 'kg', unitPrice: 50, currency: 'TRY', stock: 10 });
  await page.goto(`/products/${p.id}`);
  await expect(page.getByTestId('stock-moves')).toBeVisible();
  await expect(page.getByTestId('stock-depot')).toHaveCount(0);
  await expect(page.getByTestId('depot-breakdown')).toHaveCount(0);

  await page.goto('/products');
  await page.getByTestId('open-depots').click();
  await expect(page.getByTestId('depot-list').getByRole('listitem')).toHaveCount(1);
  await expect(page.getByTestId('depot-transfer')).toHaveCount(0);
  await page.getByTestId('depot-new').click();
  await page.getByTestId('depot-save').click();
  await expect(page.getByTestId('depot-form').getByRole('alert')).toHaveText('Depo adını yazın');
  await page.waitForTimeout(1100); // çift tıklama koruması
  await page.getByLabel('Depo adı').fill('Mağaza');
  await page.getByTestId('depot-save').click();
  await expect(page.getByTestId('depot-list')).toContainText('Mağaza');

  await page.getByTestId('depot-transfer').click();
  await expect(page.getByTestId('transfer-to')).toHaveValue(/.+/); // tek hedef varsa seçili gelir
  await page.getByTestId('transfer-item-search').click();
  await page.getByTestId('transfer-item-opt').filter({ hasText: 'Pirinç' }).click();
  await page.getByLabel('Pirinç miktarı').fill('12');
  await page.getByTestId('transfer-save').click();
  await expect(page.getByRole('alert').filter({ hasText: 'bu depoda 10 kg var' })).toBeVisible();
  await page.waitForTimeout(1100);
  await page.getByLabel('Pirinç miktarı').fill('2,5');
  await page.getByTestId('transfer-save').click();
  await expect(page.getByTestId('transfer-row')).toContainText('Ana Depo → Mağaza');
  await expect(page.getByTestId('transfer-row')).toContainText('Pirinç: 2,5 kg');

  await page.goto(`/products/${p.id}`);
  await expect(page.getByTestId('depot-breakdown')).toContainText('Mağaza2,5 kg');
  await expect(page.getByTestId('stock-moves')).toContainText('Taşındı');
  await page.getByTestId('depot-breakdown').getByRole('link', { name: 'Mağaza' }).click();
  await expect(page.getByTestId('depot-stock')).toContainText('Pirinç');
  await page.getByTestId('depot-moves-tab').click();
  await expect(page.getByTestId('depot-move-row')).toContainText('+2,5 kg');

  // Dolu depo silinmez; geri alınınca silinir (geçmişi olmadığı için)
  page.on('dialog', d => d.accept());
  await page.getByTestId('depot-more').click();
  await page.getByTestId('depot-delete').click();
  await expect(page.getByRole('alert').filter({ hasText: /Mağaza/ })).toBeVisible();
  await page.goto('/products/depolar');
  await page.getByRole('button', { name: 'Geri al' }).click();
  await expect(page.getByTestId('transfer-row')).toHaveCount(0);
});

test('alış ve satışta depo seçimi: varsayılan Ana Depo, seçilen depo detayda yazar', async ({ page }) => {
  await firm(page, 'belge');
  const c = await post(page, '/api/customers', { name: 'Market', currency: 'TRY' });
  const s = await post(page, '/api/suppliers', { name: 'Toptancı', currency: 'TRY' });
  const p = await post(page, '/api/products', { name: 'Pirinç', unit: 'kg', unitPrice: 50, currency: 'TRY', stock: 10 });
  await page.goto(`/invoices/new?customerId=${c.id}`);
  await expect(page.getByTestId('document-save').or(page.getByRole('button', { name: /Kaydet/ })).first()).toBeVisible();
  await expect(page.locator('#doc-depot')).toHaveCount(0);

  const d = await post(page, '/api/warehouses', { name: 'Mağaza' });
  await page.goto(`/invoices/new?customerId=${c.id}`);
  await expect(page.locator('#doc-depot')).toHaveValue('');
  await expect(page.locator('#doc-depot option')).toHaveText(['Ana Depo', 'Mağaza']);

  const pur = await post(page, '/api/purchases', { supplierId: s.id, currency: 'TRY', warehouseId: d.id, items: [{ productId: p.id, qty: 5, unitPrice: 30 }] });
  await page.goto(`/purchases/${pur.id}`);
  await expect(page.getByTestId('detail-header')).toContainText('Mağaza');
  await page.goto(`/purchases/${pur.id}/edit`);
  await expect(page.locator('#doc-depot')).toHaveValue(d.id);
  const inv = await post(page, '/api/invoices', { customerId: c.id, warehouseId: d.id, items: [{ productId: p.id, description: 'Pirinç', quantity: 2, unitPrice: 50 }] });
  await page.goto(`/invoices/${inv.id}/edit`);
  await expect(page.locator('#doc-depot')).toHaveValue(d.id);

  // Elle stok girişi seçilen depoya
  await page.goto(`/products/${p.id}`);
  await page.getByTestId('stock-depot').selectOption({ label: 'Mağaza' });
  await page.getByPlaceholder(/Miktar|miktar/).first().fill('4');
  await page.getByRole('button', { name: /^Ekle/ }).first().click();
  await expect(page.getByTestId('depot-breakdown')).toContainText('Mağaza7 kg');
  await expect(page.getByTestId('depot-breakdown')).toContainText('Ana Depo10 kg');
});
