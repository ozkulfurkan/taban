import { test, expect } from '@playwright/test';

// Ekstre ve fatura sayfası: "E-posta gönder" → onay → "Gönderildi". Adres yoksa uyarı gösterilir.
// Gerçek e-posta gitmez: test sunucusu gönderimi NOTIFY_OUTBOX dosyasına yazar.
test.skip(!process.env.NOTIFY_OUTBOX, 'NOTIFY_OUTBOX tanımlı olmalı (sunucu ile aynı)');

const RUN = Date.now().toString(36);

test('ekstre ve fatura e-postayla gönderilir; adresi olmayan caride uyarı çıkar', async ({ page }) => {
  const cus = await (await page.request.post('/api/customers', { data: { name: `Posta Müşteri ${RUN}`, currency: 'TRY', email: `posta-${RUN}@example.test` } })).json();
  const res = await page.request.post('/api/invoices', { data: { customerId: cus.id, items: [{ description: 'Posta Tabanı', quantity: 2, unitPrice: 15 }] } });
  expect(res.ok(), await res.text()).toBeTruthy();
  const inv = await res.json();

  await page.goto(`/customers/${cus.id}/ekstre`);
  await page.getByTestId('statement-email').click();
  const modal = page.getByTestId('doc-email-modal');
  await expect(modal).toContainText(`posta-${RUN}@example.test`);
  await modal.getByTestId('doc-email-send').click();
  await expect(modal.getByTestId('doc-email-sent')).toContainText('Gönderildi');

  await page.goto(`/invoices/${inv.id}`);
  await page.getByTestId('invoice-more').click();
  await page.getByTestId('invoice-email').click();
  await expect(page.getByTestId('doc-email-modal')).toContainText(`posta-${RUN}@example.test`);
  await page.getByTestId('doc-email-send').click();
  await expect(page.getByTestId('doc-email-sent')).toContainText('Gönderildi');

  const bare = await (await page.request.post('/api/customers', { data: { name: `Postasız ${RUN}`, currency: 'TRY' } })).json();
  await page.goto(`/customers/${bare.id}/ekstre`);
  await page.getByTestId('statement-email').click();
  await expect(page.getByTestId('doc-email-noaddr')).toBeVisible();
  await expect(page.getByTestId('doc-email-send')).toHaveCount(0);
});
