import { test, expect } from '@playwright/test';

// B-3: maliyet tek yerde (ürün kartının alanları); Maliyet Hesaplama ekranı canlı hesaplar ve ürüne yazar.
test('eski adresler yeni maliyet hesabına gider', async ({ page }) => {
  await page.goto('/calculations/new');
  await expect(page).toHaveURL(/\/maliyet\/yeni/);
  await page.goto('/calculations');
  await expect(page.getByTestId('calc-info')).toBeVisible();
  await page.getByTestId('calc-new-product').click();
  await expect(page).toHaveURL(/\/maliyet\/yeni/);
});

test('canlı maliyet: hammadde, işçilik, marj → ürün; fiyat elle yazılınca marj değişir', async ({ page }) => {
  const RUN = Date.now().toString(36);
  await page.goto('/maliyet/yeni');
  await page.getByTestId('cost-name').fill(`Canlı ${RUN}`);
  // Ekrandan çıkmadan yeni hammadde
  await page.getByTestId('cost-material-0').selectOption('+');
  await page.getByTestId('cost-mat-name').fill(`TPU ${RUN}`);
  await page.getByTestId('cost-mat-price').fill('100');
  await page.getByLabel('Hammadde dövizi').selectOption('TRY');
  await page.getByTestId('cost-mat-save').click();
  await expect(page.getByTestId('cost-material-0').locator('option:checked')).toHaveText(`TPU ${RUN}`);
  await page.getByTestId('cost-grams-0').fill('200');
  await page.getByTestId('cost-waste-0').fill('10'); // 220 gr × 100 = 22
  await page.getByTestId('cost-labor').fill('8');
  await expect(page.getByTestId('cost-total')).toHaveText('30,00 TRY');
  await expect(page.getByTestId('cost-layers').locator('li')).toHaveCount(2);
  await page.getByTestId('cost-margin-40').click();
  await expect(page.getByTestId('cost-price')).toHaveValue('50');
  await page.getByTestId('cost-price').fill('60');
  await expect(page.getByTestId('cost-margin-text')).toHaveText('%50');
  await page.getByRole('button', { name: 'Ürün olarak kaydet' }).click();
  await page.waitForURL(/\/maliyet\/(?!yeni)[^/]+$/);
  const id = page.url().split('/').pop();
  const p = await (await page.request.get(`/api/products/${id}`)).json();
  expect(p).toMatchObject({ name: `Canlı ${RUN}`, unitPrice: 60, currency: 'TRY', laborCostPerPair: 8 });
  expect(p.parts).toEqual([expect.objectContaining({ gramsPerPiece: 200, wasteRate: 10 })]);
  await page.goto('/maliyet');
  await expect(page.getByTestId(`cost-row-${id}`)).toContainText('30,00 TRY');
  await expect(page.getByTestId(`cost-row-${id}`)).toContainText('Kâr %50');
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
