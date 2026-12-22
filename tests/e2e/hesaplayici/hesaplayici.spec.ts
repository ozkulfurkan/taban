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
    await expect(page.getByTestId('calc-usd')).toHaveValue('40'); // yeni hesapta kur kendiliğinden gelir
    const qty = page.getByTestId('calc-qty-0'), ex = page.getByTestId('calc-ex-0'), inc = page.getByTestId('calc-inc-0');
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
    await expect(page.getByTestId('calc-usd')).toHaveValue('40');
    await page.locator('input[placeholder="Malzeme adı"]').first().fill('PU');
    await page.getByTestId('calc-qty-0').fill('1');
    await page.getByLabel('1. satır dövizi').selectOption('USD');
    await page.getByTestId('calc-ex-0').fill('2'); // KDV hariç 2 $ → KDV dahil 2,40 $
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

  test('kazan görseli payları gösterir; adsız satır kayıttan sessizce düşmez', async ({ page }) => {
    await page.route('**/api/tcmb-rates', r => r.fulfill({ json: { usd: 40, eur: 45 } }));
    await page.goto('/hesaplayici/new');
    await page.getByPlaceholder('Örn: Beyaz Taban Formülü #1').fill(`Karışım ${Date.now()}`);
    await page.getByPlaceholder('Malzeme adı').first().fill('SBS');
    await page.getByTestId('calc-qty-0').fill('3');
    await page.getByTestId('calc-ex-0').fill('100');
    await page.getByTestId('calc-add').click();
    await page.getByTestId('calc-qty-1').fill('1');
    await page.getByTestId('calc-ex-1').fill('20');
    await expect(page.getByTestId('calc-share-0')).toHaveText('%75');
    await expect(page.getByTestId('cost-layers').locator('li')).toHaveCount(2);
    await expect(page.getByTestId('calc-tl-kg')).toHaveText('96,00 ₺'); // (300 + 20) × 1,2 / 4
    await page.getByRole('button', { name: 'Kaydet', exact: true }).click();
    await expect(page.getByTestId('calc-error')).toContainText('2. satırda malzeme adı yok');
    await page.getByPlaceholder('Malzeme adı').nth(1).fill('Kalsit');
    await page.waitForTimeout(1100); // çift dokunma koruması (SubmitGuard) aynı düğmeyi 1 sn kilitler
    await page.getByRole('button', { name: 'Kaydet', exact: true }).click();
    await page.waitForURL(/\/hesaplayici\/(?!new)[^/]+$/);
    await expect(page.getByTestId('calc-tl-kg')).toHaveText('96,00 ₺');
  });
});
