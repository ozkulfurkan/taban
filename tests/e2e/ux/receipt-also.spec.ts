import { test, expect, type Page } from '@playwright/test';

// "Makbuz da kes": tahsilat / ödeme penceresinde işaretlenince kayıtla birlikte makbuz kesilir (bekleyenlere düşmez).
// Makbuz listeden "Paylaş" ile WhatsApp / e-posta linki üretilir; link giriş yapmadan makbuzu açar.
async function nakit(page: Page, open: string, item: string, amount: string) {
  await page.getByTestId(open).click();
  await page.getByTestId(item).click();
  const form = page.locator('form').filter({ has: page.getByTestId('receipt-also') });
  await form.locator('input[inputmode="decimal"]').first().fill(amount);
  const box = page.getByTestId('receipt-also');
  if (!(await box.isChecked())) await box.check();
  await form.getByRole('button', { name: /Kaydet|Save/ }).click();
  await expect(form).toHaveCount(0);
}

test('müşteri: nakit tahsilatta makbuz da kesilir; paylaş linki giriş yapmadan açılır', async ({ page, browser }) => {
  const RUN = Date.now().toString(36);
  const accounts = await (await page.request.get('/api/accounts')).json();
  test.skip(!(accounts as any[]).some(a => (a.currency || 'TRY') === 'TRY'), 'TL hesabı yok');
  const c = await (await page.request.post('/api/customers', { data: { name: `Makbuzlu ${RUN}`, currency: 'TRY', phone: '0532 111 22 33' } })).json();
  await page.goto(`/customers/${c.id}`);
  await nakit(page, 'tahsilat-al', 'tahsilat-nakit', '777');

  await expect.poll(async () => (await (await page.request.get(`/api/receipts?customerId=${c.id}`)).json()).total).toBe(1);
  const cand = await (await page.request.get(`/api/receipts/candidates?type=TAHSILAT&customerId=${c.id}`)).json();
  expect(cand.payments).toHaveLength(0);

  // Seçim hatırlanır
  await page.reload();
  await page.getByTestId('tahsilat-al').click();
  await page.getByTestId('tahsilat-nakit').click();
  await expect(page.getByTestId('receipt-also')).toBeChecked();
  await page.keyboard.press('Escape');
  await page.goto(`/customers/${c.id}/odemeler`);

  const row = page.getByTestId('party-receipt-row').first();
  await row.getByTestId('receipt-share').click();
  const url = await page.getByTestId('receipt-share-url').inputValue();
  expect(url).toMatch(/\/makbuz\/[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{32}$/);
  await expect(page.getByTestId('receipt-share-wa')).toHaveAttribute('href', /^https:\/\/wa\.me\/905321112233\?text=.*TM-/);
  await expect(page.getByTestId('receipt-share-mail')).toHaveAttribute('href', /^mailto:\?subject=Tahsilat%20Makbuzu%20TM-/);

  const anon = await browser.newContext({ storageState: { cookies: [], origins: [] } });
  const p2 = await anon.newPage();
  await p2.goto(new URL(url).pathname);
  await expect(p2).toHaveURL(/\/makbuz\//);
  await expect(p2.getByTestId('shared-receipt-no')).toHaveText(/^TM-/);
  await expect(p2.frameLocator('[data-testid="shared-receipt-frame"]').locator('body')).toContainText('777,00 TRY');
  await p2.goto('/makbuz/bozuk.token');
  await expect(p2.getByTestId('shared-receipt-error')).toBeVisible();
  await anon.close();
});

test('tedarikçi: nakit ödemede tediye makbuzu da kesilir', async ({ page }) => {
  const RUN = Date.now().toString(36);
  const s = await (await page.request.post('/api/suppliers', { data: { name: `Tediye ${RUN}`, currency: 'TRY' } })).json();
  await page.goto(`/suppliers/${s.id}`);
  await nakit(page, 'odeme-yap', 'odeme-nakit', '456');
  await expect.poll(async () => (await (await page.request.get(`/api/receipts?supplierId=${s.id}`)).json()).receipts.map((r: any) => r.type)).toEqual(['TEDIYE']);
  const cand = await (await page.request.get(`/api/receipts/candidates?type=TEDIYE&supplierId=${s.id}`)).json();
  expect(cand.payments).toHaveLength(0);
});
