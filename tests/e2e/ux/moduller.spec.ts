import { test, expect } from '@playwright/test';

// B-4: Ayarlar → Kullandığım modüller; kapatılan modül menüden kalkar, tekrar açılınca gelir.
test('personel modülü kapatılınca menüde görünmez; sayfa açılmaya devam eder', async ({ page }) => {
  await page.request.put('/api/company', { data: { disabledModules: [] } });
  await page.goto('/settings');
  const nav = page.locator('aside');
  await expect(nav.getByRole('link', { name: 'Personel Takip' })).toBeVisible();
  await page.getByTestId('module-personel').click();
  await expect(page.getByTestId('module-personel')).toHaveAttribute('aria-checked', 'false');
  await page.reload();
  await expect(nav.getByRole('link', { name: 'Personel Takip' })).toHaveCount(0);
  await page.goto('/personnel');
  await expect(page).toHaveURL(/\/personnel/);
  await page.goto('/settings');
  await page.getByTestId('module-personel').click();
  await expect(page.getByTestId('module-personel')).toHaveAttribute('aria-checked', 'true');
  await page.reload();
  await expect(nav.getByRole('link', { name: 'Personel Takip' })).toBeVisible();
});
