import { test, expect } from '@playwright/test';

// Test raporu H-6: tarayıcı dili İngilizce olsa da giriş ekranı Türkçe açılır; TR | EN anahtarıyla değişir.
test.use({ locale: 'en-US', storageState: { cookies: [], origins: [] } });
test('giriş sayfası varsayılan Türkçe; EN seçilince tamamen İngilizce', async ({ page }) => {
  await page.goto('/login');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Giriş');
  await expect(page.getByText('Portallar')).toBeVisible();
  await page.getByTestId('auth-lang-en').click();
  await expect(page.getByRole('heading', { level: 1 })).not.toContainText('Giriş');
  await expect(page.getByText('Portals')).toBeVisible();
  await expect(page.getByText('Forgot password?')).toBeVisible();
  await expect(page.getByText('Müşteri portalı')).toHaveCount(0);
  await page.getByTestId('auth-lang-tr').click();
  await expect(page.getByText('Portallar')).toBeVisible();
});
