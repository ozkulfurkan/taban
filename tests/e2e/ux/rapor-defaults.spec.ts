import { test, expect } from '@playwright/test';

// Test raporu (12/2026) PR-1, ekran tarafı: firma KDV'si faturada varsayılan (H-3), yeni belge TL ile açılır ve
// kur girilmemişse uyarı (H-4), maliyet hesaplamada TL hammadde kurla çevrilir (H-1).
test.describe('Varsayılanlar ve döviz çevirisi', () => {
  test('yeni fatura firmanın KDV oranı ve TL ile açılır; kur 1 iken dövizde uyarı', async ({ page }) => {
    await page.route('**/api/company', async r => {
      if (r.request().method() !== 'GET') return r.continue();
      const res = await r.fetch(); const body = await res.json();
      await r.fulfill({ json: { ...body, vatRate: 20, usdToTry: 1, eurToTry: 1 } });
    });
    await page.goto('/invoices/new');
    await expect(page.locator('#doc-vat')).toHaveValue('20');
    await expect(page.locator('#doc-currency')).toHaveValue('TRY');
    await expect(page.getByTestId('doc-rate-missing')).toHaveCount(0);
    await page.locator('#doc-currency').selectOption('USD');
    await expect(page.getByTestId('doc-rate-missing')).toBeVisible();
  });

  // Maliyet hesaplamada döviz çevirisi (H-1): eski "Taban Hesaplama" formu B-3 ile kaldırıldı; yeni hesap ürün kartında
  // (app/products/[id]) yapılır ve zaten çeviriyor. Sunucu tarafı tests/security/rapor-fixes.spec.ts'te.
});
