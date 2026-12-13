import { test, expect } from '@playwright/test';

// G-19 + G-22: hammaddeci maliyet hesaplayıcı — hazır (SBS, Kalsit…) satır yok; ondalıklı sayı yazılabilir.
test.describe('Maliyet hesaplayıcı (hammaddeci)', () => {
  test('tek boş satırla başlar, hazır hammadde adı yok', async ({ page }) => {
    await page.goto('/hesaplayici/new');
    await expect(page.locator('input[placeholder="Malzeme adı"]')).toHaveCount(1);
    await expect(page.locator('input[placeholder="Malzeme adı"]').first()).toHaveValue('');
    for (const n of ['SBS', 'Kalsit', 'Titandiyoksit']) await expect(page.locator(`input[value="${n}"]`)).toHaveCount(0);
  });

  test('miktar ve fiyatta virgüllü ondalık yazılabilir; KDV karşılığı hesaplanır', async ({ page }) => {
    await page.route('**/api/tcmb-rates', r => r.fulfill({ json: { usd: 40, eur: 45 } }));
    await page.goto('/hesaplayici/new');
    const nums = page.locator('input[inputmode=decimal]');
    await expect(nums).toHaveCount(6); // kur USD, kur EUR, miktar, KDV hariç, KDV dahil, işçilik
    const qty = nums.nth(2), ex = nums.nth(3), inc = nums.nth(4);
    await qty.click(); await page.keyboard.type('12,5');
    await expect(qty).toHaveValue('12.5');
    await ex.click(); await page.keyboard.type('0,0625');
    await expect(ex).toHaveValue('0.0625');
    await expect(inc).toHaveValue('0.075'); // %20 KDV
    await inc.fill(''); await inc.click(); await page.keyboard.type('1.234,56');
    await expect(inc).toHaveValue('1234.56');
    await expect(ex).toHaveValue('1028.8');
  });
});
