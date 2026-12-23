import { test, expect, type Page } from '@playwright/test';
import { prisma, createCompany, cleanup, PASSWORD } from '../../security/helpers';

// G-81a: satış ve alış detayı. Üstte en çok üç düğme ve "Diğer"; gelen e-Faturanın kalemleri sayfanın ana tablosunda.

test.use({ storageState: { cookies: [], origins: [] } });
test.afterAll(async () => { await cleanup(); });

async function firm(page: Page, name: string, companyType: 'GENERAL_MANUFACTURER' | 'TRADE_SERVICE') {
  const co = await createCompany(`detay-${name}-${Date.now().toString(36)}`);
  await prisma.company.update({ where: { id: co.companyId }, data: { companyType } });
  await page.addInitScript(() => localStorage.setItem('whats_new_v20260510', '1'));
  const { csrfToken } = await (await page.request.get('/api/auth/csrf')).json();
  await page.request.post('/api/auth/callback/credentials', { form: { email: co.ownerEmail, password: PASSWORD, csrfToken, json: 'true' } });
  return co;
}
async function post(page: Page, url: string, data: any) {
  const r = await page.request.post(url, { data });
  expect(r.ok(), `${url} ${await r.text()}`).toBeTruthy();
  return r.json();
}

test('satış ve alış: üstte üç iş düğmesi; tahsilat ve ödeme sayfadan girilir; silme sorar', async ({ page }) => {
  await firm(page, 'dugme', 'TRADE_SERVICE');
  const c = await post(page, '/api/customers', { name: 'Market', currency: 'TRY' });
  const s = await post(page, '/api/suppliers', { name: 'Toptancı', currency: 'TRY' });
  const p = await post(page, '/api/products', { name: 'Pirinç', unit: 'kg', unitPrice: 50, currency: 'TRY', stock: 10 });
  const inv = await post(page, '/api/invoices', { customerId: c.id, items: [{ productId: p.id, description: 'Pirinç', quantity: 2, unitPrice: 50 }] });
  const pur = await post(page, '/api/purchases', { supplierId: s.id, currency: 'TRY', items: [{ productId: p.id, qty: 5, unitPrice: 30 }] });

  await page.goto(`/invoices/${inv.id}`);
  const actions = page.getByTestId('detail-actions');
  await expect(actions.getByRole('button')).toHaveText([/Tahsilat gir/, /Yazdır/, /e-Belge/, /Diğer/]);
  await expect(page.getByRole('cell', { name: '2 kg' })).toBeVisible();
  await expect(page.getByRole('columnheader', { name: 'İndirim' })).toHaveCount(0);
  await page.getByTestId('invoice-collect').click();
  await page.getByTestId('quick-payment').getByRole('button', { name: 'Kaydet' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Tutarı yazın' })).toBeVisible();
  await page.waitForTimeout(1100); // çift tıklama koruması (submit-guard)
  await page.locator('#qp-amount').fill('40');
  await page.getByTestId('quick-payment').getByRole('button', { name: 'Kaydet' }).click();
  await expect(page.getByTestId('quick-payment')).toHaveCount(0);
  await expect(page.getByTestId('invoice-customer-balance')).toContainText('60,00');

  await page.goto(`/purchases/${pur.id}`);
  await expect(actions.getByRole('button')).toHaveText([/Ödeme yap/, /Yazdır/, /Diğer/]);
  await page.getByTestId('purchase-pay').click();
  await page.locator('#qp-amount').fill('50');
  await page.getByTestId('quick-payment').getByRole('button', { name: 'Kaydet' }).click();
  await expect(page.getByTestId('purchase-supplier-balance')).toContainText('100,00');

  await page.getByTestId('purchase-more').click();
  await page.getByTestId('purchase-delete').click();
  await expect(page.getByText('Emin misiniz?')).toBeVisible();
  await page.getByTestId('confirm-yes').click();
  await expect(page).toHaveURL(new RegExp(`/suppliers/${s.id}$`));
  expect((await prisma.product.findUniqueOrThrow({ where: { id: p.id } })).stock).toBe(8);
});

test('gelen e-Faturadan alış: kalemler ana tabloda; stoğa alınınca karşılığı yazar; elle düzenlenince ayrı liste çıkar', async ({ page }) => {
  const co = await firm(page, 'efatura', 'GENERAL_MANUFACTURER');
  const s = await post(page, '/api/suppliers', { name: 'Granül A.Ş.', currency: 'TRY' });
  const pur = await prisma.purchase.create({ data: { companyId: co.companyId, supplierId: s.id, invoiceNo: 'DNM1', date: new Date(), currency: 'TRY', total: 1200, vatRate: 20 } });
  const line = (i: number, name: string, qty: number, unitCode: string, unitPrice: number) => ({ i, name, code: null, qty, unitCode, unitPrice, net: qty * unitPrice, vatRate: 20 });
  await prisma.incomingDocument.create({ data: {
    companyId: co.companyId, kind: 'EFATURA', uuid: `detay-${co.companyId}`, documentNo: 'DNM1', issueDate: new Date(), senderName: 'Granül A.Ş.', payable: 1200, currency: 'TRY', status: 'LINKED', purchaseId: pur.id,
    lines: [line(1, 'PU Granül', 400, 'KGM', 2), line(2, 'Nakliye bedeli', 1, 'C62', 200)],
  } as any });

  await page.goto(`/purchases/${pur.id}`);
  const details = page.getByTestId('purchase-details');
  await expect(details.getByTestId('einvoice-line')).toHaveCount(2);
  await expect(details).toContainText('1.200,00 TRY');
  await expect(details.getByTestId('einvoice-lines-status')).toHaveText('Stoğa henüz girmedi');

  await details.getByTestId('einvoice-match-open').click();
  await page.getByTestId('match-save').click();
  await expect(details.getByTestId('einvoice-lines-status')).toHaveText('Stoğa işlendi');
  await expect(details.getByTestId('einvoice-line').first()).toContainText('PU Granül');
  await expect(details.getByTestId('einvoice-line').nth(1)).toContainText('Stoğa girmez');
  await expect(page.getByTestId('purchase-stock-lines')).toHaveCount(0);

  // Alış sonradan elle değişirse stoğa işlenen kalemler ayrıca görünür
  await prisma.purchaseMaterial.updateMany({ where: { purchaseId: pur.id }, data: { kgAmount: 390 } });
  await page.reload();
  await expect(page.getByTestId('purchase-stock-lines')).toBeVisible();

  const pdf = await page.request.get(`/api/purchases/${pur.id}/pdf`);
  expect(pdf.headers()['content-type']).toBe('application/pdf');
  expect((await pdf.body()).subarray(0, 4).toString()).toBe('%PDF');
  const other = await firm(page, 'baska', 'TRADE_SERVICE');
  expect(other.companyId).not.toBe(co.companyId);
  expect((await page.request.get(`/api/purchases/${pur.id}/pdf`)).status()).toBe(404);
});
