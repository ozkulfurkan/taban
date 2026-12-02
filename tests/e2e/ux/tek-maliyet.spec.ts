import { test, expect } from '@playwright/test';

// B-3: maliyet tek yerde (ürün kartı); eski hesaplama ekranları okunur ve ürüne dönüştürülür.
test('yeni hesaplama adresi ürün ekranına gider; geçmiş sayfası açıklama ve ürün düğmesi gösterir', async ({ page }) => {
  await page.goto('/calculations/new');
  await expect(page).toHaveURL(/\/products\/new\?from=maliyet/);
  await expect(page.getByRole('heading', { name: 'Maliyet Hesaplama' })).toBeVisible();
  await expect(page.getByTestId('maliyet-steps')).toBeVisible();
  await page.goto('/calculations');
  await expect(page.getByTestId('calc-info')).toBeVisible();
  await page.getByTestId('calc-new-product').click();
  await expect(page).toHaveURL(/\/products\/new\?from=maliyet/);
});

test('eski hesaplamadan ürün oluşturulur', async ({ page }) => {
  const RUN = Date.now().toString(36);
  const m = await (await page.request.post('/api/materials', { data: { name: `C2P ${RUN}`, pricePerKg: 1, currency: 'USD' } })).json();
  const c = await (await page.request.post('/api/calculations', { data: {
    name: `Eski ${RUN}`, currency: 'USD', laborMethod: 'direct', laborCurrency: 'USD', laborCostPerPair: 0.5, paintCost: 0, profitMargin: 20, vatRate: 0,
    parts: [{ partName: 'Taban', materialId: m.id, grossWeight: 100, wasteRate: 0 }],
  } })).json();
  await page.goto(`/calculations/${c.id}`);
  await page.getByTestId('calc-to-product').click();
  await expect(page).toHaveURL(/\/products\/[^/?]+\?edit=true&created=1/);
  await expect(page.getByText(`Eski ${RUN}`).first()).toBeVisible();
});
