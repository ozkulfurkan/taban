import { test, expect } from '@playwright/test';

// B-11: rapor ekranında dönem görünür, diğer filtreler "Filtreler" altında.
// B-12: müşteri/tedarikçi formunda yalnız ad ve para birimi; diğerleri isteğe bağlı bölümde.
test('yeni müşteri: yalnız ad ve para birimiyle kaydedilir; isteğe bağlı alanlar açılınca görünür', async ({ page }) => {
  await page.goto('/customers/new');
  await expect(page.getByText('Vergi Kimlik No (VKN)')).toHaveCount(0);
  await page.getByTestId('party-more').click();
  await expect(page.getByText('Vergi Kimlik No (VKN)')).toBeVisible();
  await page.getByTestId('party-more').click();
  const name = `Sade Müşteri ${Date.now().toString(36)}`;
  await page.locator('input').first().fill(name);
  await page.getByRole('button', { name: /Kaydet|Save/ }).click();
  await expect(page).toHaveURL(/\/customers\/(?!new)[^/]+$/);
  await expect(page.getByText(name).first()).toBeVisible();
});

test('yeni tedarikçi: isteğe bağlı alanlar kapalı başlar', async ({ page }) => {
  await page.goto('/suppliers/new');
  await expect(page.getByTestId('party-more')).toBeVisible();
  await expect(page.locator('textarea')).toHaveCount(0);
  await page.getByTestId('party-more').click();
  await expect(page.locator('textarea').first()).toBeVisible();
});

test('rapor: filtreler düğmeyle açılır, dönem her zaman görünür', async ({ page }) => {
  await page.goto('/raporlar/satis-alis');
  await expect(page.getByRole('button', { name: 'Bu ay' })).toBeVisible();
  await expect(page.getByTestId('filters-panel')).toHaveCount(0);
  await page.getByTestId('filters-toggle').click();
  await expect(page.getByTestId('filters-panel')).toBeVisible();
  await expect(page.getByTestId('filter-payment')).toBeVisible();
});
