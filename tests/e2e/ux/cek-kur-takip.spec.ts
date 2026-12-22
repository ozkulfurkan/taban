import { test, expect } from '@playwright/test';

// Kur takipli çek (arayüz): cari → Çek kaydı → Kur takipli + USD; portföyde "Kur Takipli" sekmesi.
// Ekstre: hareket türleri satır boyu farklı renkte, renk açıklaması görünür.

const RUN = Date.now().toString(36);
const day = (offset: number) => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);

test('kur takipli çek kaydı ve portföy sekmesi', async ({ page }) => {
  const cus = await (await page.request.post('/api/customers', { data: { name: `Kur Müşteri ${RUN}`, currency: 'TRY' } })).json();
  await page.goto(`/customers/${cus.id}`);
  await page.getByTestId('tahsilat-al').click();
  await page.getByTestId('tahsilat-cek').click();
  await page.getByRole('button', { name: /Çek Ekle|Add Check/i }).click();

  await page.locator('input[type="date"]').last().fill(day(45));
  await page.getByTestId('cek-sahibi').fill('Keşideci A.Ş.');
  await page.getByPlaceholder('0.00').first().fill('100000');
  await page.getByTestId('cek-kur-takip').check();
  await page.getByTestId('cek-kur-doviz').selectOption('USD');
  await page.getByTestId('cek-kur-alis').fill('40');
  await expect(page.getByTestId('cek-kur-karsilik')).toContainText('2.500,00 USD');
  await page.getByTestId('cek-tanim-ok').click();
  await expect(page.getByTestId('kur-badge').first()).toContainText('USD');
  await page.locator('button[data-submit]').click();
  await expect(page.locator('button[data-submit]')).toHaveCount(0);

  await page.goto('/cek-portfolyo');
  // Portföy sekmesinde rozet
  const row = page.locator('tr', { hasText: `Kur Müşteri ${RUN}` }).first();
  await expect(row.getByTestId('kur-badge')).toContainText('Kur takipli');
  // Kur Takipli sekmesi: döviz karşılığı ve özet
  await page.getByRole('button', { name: /^Kur Takipli$|^FX-linked$/ }).click();
  const kurRow = page.locator('tr', { hasText: `Kur Müşteri ${RUN}` }).first();
  await expect(kurRow.getByTestId('kur-cell')).toContainText('2.500,00 USD');
  await expect(page.getByTestId('kur-summary')).toContainText('USD');
});

test('ekstre: alış ve ödeme satırları farklı renkte, lejant görünür', async ({ page }) => {
  const sup = await (await page.request.post('/api/suppliers', { data: { name: `Renk Ted ${RUN}`, currency: 'TRY' } })).json();
  const mat = await (await page.request.post('/api/materials', { data: { name: `Renk Mal ${RUN}`, pricePerKg: 2, currency: 'TRY' } })).json();
  await page.request.post('/api/purchases', { data: { supplierId: sup.id, items: [{ materialId: mat.id, qty: 10, unitPrice: 2 }] } });
  const pay = await page.request.post('/api/payments', { data: { supplierId: sup.id, amount: 5, currency: 'TRY', method: 'Nakit', type: 'PAID', date: day(0) } });
  expect(pay.ok(), await pay.text()).toBeTruthy();

  await page.goto(`/suppliers/${sup.id}/ekstre`);
  const alis = page.locator('tr[data-group="alis"]').first();
  const odeme = page.locator('tr[data-group="odeme"]').first();
  await expect(alis).toBeVisible();
  await expect(odeme).toBeVisible();
  const bg = (l: typeof alis) => l.evaluate(el => getComputedStyle(el).backgroundColor);
  expect(await bg(alis)).not.toBe(await bg(odeme));
  expect(await bg(alis)).not.toBe('rgba(0, 0, 0, 0)');
  await expect(page.getByTestId('statement-legend')).toContainText('Alış');
  await expect(page.getByTestId('statement-legend')).toContainText('Ödeme');
});
