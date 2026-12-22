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
    await expect(nums).toHaveCount(8); // kur USD, kur EUR, vade %, vade ay, miktar, KDV hariç, KDV dahil, işçilik
    const qty = nums.nth(4), ex = nums.nth(5), inc = nums.nth(6);
    await qty.click(); await page.keyboard.type('12,5');
    await expect(qty).toHaveValue('12.5');
    await ex.click(); await page.keyboard.type('0,0625');
    await expect(ex).toHaveValue('0.0625');
    await expect(inc).toHaveValue('0.075'); // %20 KDV
    await inc.fill(''); await inc.click(); await page.keyboard.type('1.234,56');
    await expect(inc).toHaveValue('1234.56');
    await expect(ex).toHaveValue('1028.8');
  });

  test('vade farkı: %4 × 6 ay → 1,24; 7 ay → 1,28; kaydedilip geri okunur', async ({ page }) => {
    await page.route('**/api/tcmb-rates', r => r.fulfill({ json: { usd: 40, eur: 45 } }));
    await page.goto('/hesaplayici/new');
    await page.getByPlaceholder('Örn: Beyaz Taban Formülü #1').fill(`Vadeli ${Date.now()}`);
    const nums = page.locator('input[inputmode=decimal]');
    await nums.nth(0).fill('40'); // USD kuru
    await page.locator('input[placeholder="Malzeme adı"]').first().fill('PU');
    await nums.nth(4).fill('1');
    await page.locator('select').nth(1).selectOption('USD'); // satır dövizi (0: KDV, 2: işçilik)
    await nums.nth(5).fill('2'); // KDV hariç 2 $ → KDV dahil 2,40 $
    await expect(page.getByTestId('vade-result')).toHaveCount(0);

    await page.getByTestId('vade-oran').fill('4');
    await page.getByTestId('vade-ay').fill('6');
    await expect(page.getByTestId('vade-carpan')).toContainText('1,24');
    await expect(page.getByTestId('vade-usd')).toHaveText('2,9760 $');
    await page.getByTestId('vade-ay').fill('7');
    await expect(page.getByTestId('vade-carpan')).toContainText('1,28');
    await expect(page.getByTestId('vade-usd')).toHaveText('3,0720 $');

    await page.getByRole('button', { name: 'Kaydet', exact: true }).click();
    await page.waitForURL(/\/hesaplayici\/(?!new)[^/]+$/);
    await page.reload();
    await expect(page.getByTestId('vade-oran')).toHaveValue('4');
    await expect(page.getByTestId('vade-ay')).toHaveValue('7');
    await expect(page.getByTestId('vade-usd')).toHaveText('3,0720 $');
  });
});
