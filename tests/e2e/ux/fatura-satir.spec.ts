import { test, expect } from '@playwright/test';

// B-7/B-8: Seçilen ürün doğrudan satıra eklenir, miktar ve fiyat satırda düzenlenir;
// KDV oranı belge başında, para biriminin yanındadır.

test('ürün seçilince pencere açılmadan satıra eklenir, satırda düzenlenir', async ({ page }) => {
  const RUN = Date.now().toString(36);
  const post = async (url: string, data: any) => {
    const r = await page.request.post(url, { data });
    expect(r.ok(), `${url} ${await r.text()}`).toBeTruthy();
    return r.json();
  };
  const customer = await post('/api/customers', { name: `Satır Müşteri ${RUN}`, currency: 'TRY' });
  await post('/api/products', { name: `Satır Taban ${RUN}`, code: `ST${RUN}`, unitPrice: 50, currency: 'TRY', stock: 100 });

  await page.goto(`/invoices/new?customerId=${customer.id}`);
  // KDV seçimi başlıkta (kalem eklemeden önce de görünür)
  await expect(page.locator('#doc-vat')).toBeVisible();
  await page.locator('#doc-vat').selectOption('0');

  await page.getByRole('textbox', { name: /arayın/ }).fill(`ST${RUN}`);
  await page.getByRole('listbox').getByRole('option').first().click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByTestId('line-qty-0')).toHaveValue('1');
  await expect(page.getByTestId('line-price-0')).toHaveValue(/^50/);

  await page.getByTestId('line-qty-0').fill('3');
  await page.getByTestId('line-price-0').fill('40');
  await expect(page.getByText('Genel Toplam').last().locator('..')).toContainText('120');

  // Detay penceresi kalem düğmesiyle açılır
  await page.getByTitle('Detay (iskonto, açıklama)').first().click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');

  await page.getByRole('button', { name: 'Faturayı Kaydet' }).click();
  await expect(page).toHaveURL(new RegExp(`/customers/${customer.id}`));
  const list = await (await page.request.get(`/api/invoices?customerId=${customer.id}`)).json();
  expect(list[0].total).toBe(120);
});
