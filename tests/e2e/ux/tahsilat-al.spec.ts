import { test, expect } from '@playwright/test';

// B-5: müşteri kartında tek tıkla "Tahsilat Al"; kasa müşterinin para birimine göre otomatik seçilir.
// Çek, Borç/Alacak Fişi ve Bakiye Düzelt "Diğer" altında. Tedarikçide aynı düzen ("Ödeme Yap").
test('müşteri: Tahsilat Al tek tıkla, kasa otomatik seçili; eksik tutarda neden yazar', async ({ page }) => {
  const RUN = Date.now().toString(36);
  const c = await (await page.request.post('/api/customers', { data: { name: `Tahsilat ${RUN}`, currency: 'TRY' } })).json();
  const accounts = await (await page.request.get('/api/accounts')).json();
  const tl = (accounts as any[]).find(a => (a.currency || 'TRY') === 'TRY');
  test.skip(!tl, 'TL hesabı yok');
  await page.goto(`/customers/${c.id}`);
  await page.getByTestId('tahsilat-al').click();
  const form = page.locator('form').filter({ has: page.getByRole('button', { name: /Kaydet|Save/ }) }).last();
  await expect(form.locator('select').first()).toHaveValue(tl.id);
  await expect(page.getByTestId('tahsilat-why')).toContainText('Tutar');
  // "Diğer" menüsünde çek, fiş, düzeltme
  await page.keyboard.press('Escape');
  await page.goto(`/customers/${c.id}`);
  await page.getByTestId('tahsilat-diger').click();
  for (const l of ['Çek ile tahsilat', 'Borç/Alacak Fişi', 'Bakiye Düzelt']) await expect(page.getByRole('button', { name: l })).toBeVisible();
});

test('tedarikçi: Ödeme Yap tek tıkla', async ({ page }) => {
  const RUN = Date.now().toString(36);
  const s = await (await page.request.post('/api/suppliers', { data: { name: `Ödeme ${RUN}`, currency: 'TRY' } })).json();
  await page.goto(`/suppliers/${s.id}`);
  await page.getByTestId('odeme-yap').click();
  await expect(page.locator('select').filter({ hasText: /Kasa|Hesap/ }).first()).not.toHaveValue('');
  await page.goto(`/suppliers/${s.id}`);
  await page.getByTestId('odeme-diger').click();
  await expect(page.getByRole('button', { name: 'Çek ile ödeme' })).toBeVisible();
});
