import { test, expect } from '@playwright/test';

// G-86: ürün seç, önizle, satır çıkar, uygula, geri al (geniş ekran ve telefon).
const RUN = Date.now().toString(36);
for (const width of [1280, 390]) {
  test(`toplu fiyat ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    const mk = async (n: string, unitPrice: number) => (await (await page.request.post('/api/products', { data: { name: `Zam ${width} ${RUN} ${n}`, unit: 'çift', unitPrice, currency: 'TRY' } })).json()).id as string;
    const [a, b] = [await mk('A', 100), await mk('B', 41.3)];
    const price = async (id: string) => (await (await page.request.get(`/api/products/${id}`)).json()).unitPrice;
    await page.goto('/products');
    await page.getByTestId('products-more').click();
    await page.getByTestId('open-bulk-price').click();
    await page.getByTestId('price-search').fill(`Zam ${width} ${RUN}`);
    await page.getByTestId('price-all').check();
    await expect(page.getByTestId('price-count')).toContainText('2 ürün seçili');
    await page.getByTestId('price-value').fill('10');
    await page.getByTestId('price-rounding').selectOption('0.5');
    await page.getByTestId('price-preview-btn').click();
    await expect(page.getByTestId('price-row')).toHaveCount(2);
    await expect(page.getByTestId('price-row').nth(1)).toContainText('41,30 → 45,50 TRY');
    expect(await page.evaluate('document.documentElement.scrollWidth <= innerWidth')).toBe(true);
    expect(await price(a)).toBe(100);
    await page.getByTestId('price-row').first().getByRole('checkbox').uncheck();
    await page.getByTestId('price-apply').click();
    await expect(page.getByTestId('price-done')).toContainText('1 fiyat değişti');
    expect([await price(a), await price(b)]).toEqual([100, 45.5]);
    await page.getByTestId('price-revert').first().click();
    await page.getByTestId('price-revert-ok').click();
    await expect(page.getByTestId('price-done')).toContainText('1 fiyat eski haline döndü');
    expect(await price(b)).toBe(41.3);
  });
}
