import { test, expect } from '@playwright/test';

// Müşteri kartında "Tahsilat Al" açılır menü: nakit / havale, çek, Borç/Alacak Fişi, Bakiye Düzelt ("Diğer" yok).
// Nakit tahsilatta kasa müşterinin para birimine göre otomatik seçilir. Tedarikçide aynı düzen ("Ödeme Yap").
test('müşteri: Tahsilat Al tek tıkla, kasa otomatik seçili; eksik tutarda neden yazar', async ({ page }) => {
  const RUN = Date.now().toString(36);
  const c = await (await page.request.post('/api/customers', { data: { name: `Tahsilat ${RUN}`, currency: 'TRY' } })).json();
  const accounts = await (await page.request.get('/api/accounts')).json();
  const tl = (accounts as any[]).find(a => (a.currency || 'TRY') === 'TRY');
  test.skip(!tl, 'TL hesabı yok');
  await page.goto(`/customers/${c.id}`);
  await page.getByTestId('tahsilat-al').click();
  for (const l of ['Nakit / Havale / Kart', 'Çek ile tahsilat', 'Borç/Alacak Fişi', 'Bakiye Düzelt']) await expect(page.getByRole('button', { name: l })).toBeVisible();
  await expect(page.getByTestId('tahsilat-diger')).toHaveCount(0);
  await page.getByTestId('tahsilat-nakit').click();
  const form = page.locator('form').filter({ has: page.getByRole('button', { name: /Kaydet|Save/ }) }).last();
  await expect(form.locator('select').first()).toHaveValue(tl.id);
  await expect(page.getByTestId('tahsilat-why')).toContainText('Tutar');
});

test('tedarikçi: Ödeme Yap açılır menü', async ({ page }) => {
  const RUN = Date.now().toString(36);
  const s = await (await page.request.post('/api/suppliers', { data: { name: `Ödeme ${RUN}`, currency: 'TRY' } })).json();
  await page.goto(`/suppliers/${s.id}`);
  await page.getByTestId('odeme-yap').click();
  for (const l of ['Nakit / Havale / Kart', 'Çek ile ödeme', 'Borç/Alacak Fişi', 'Bakiye Düzelt']) await expect(page.getByRole('button', { name: l })).toBeVisible();
  await expect(page.getByTestId('odeme-diger')).toHaveCount(0);
  await page.getByTestId('odeme-nakit').click();
  await expect(page.locator('select').filter({ hasText: /Kasa|Hesap/ }).first()).not.toHaveValue('');
});
