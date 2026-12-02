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

  test('maliyet hesaplama: 50 TL/kg hammadde, USD hesaplamada $0,26', async ({ page }) => {
    await page.addInitScript("localStorage.setItem('app-currency', 'USD')");
    await page.route('**/api/company', async r => {
      const res = await r.fetch(); const body = await res.json();
      await r.fulfill({ json: { ...body, usdToTry: 40, eurToTry: 45 } });
    });
    await page.route('**/api/materials', r => r.fulfill({ json: [{ id: 'm-tl', name: 'TPR TL', pricePerKg: 50, currency: 'TRY' }] }));
    await page.goto('/calculations/new');
    const sel = page.locator('select').filter({ hasText: 'TPR TL' }).first();
    await expect(sel.locator('option', { hasText: 'TPR TL' })).toHaveText(/50,00 TL\/kg ≈ \$1,25\/kg/);
    await sel.selectOption('m-tl');
    await page.locator(`xpath=//label[contains(.,'Brüt')]/following::input[1]`).first().fill('200');
    await expect(page.getByText('$0,26').first()).toBeVisible();
  });
});
