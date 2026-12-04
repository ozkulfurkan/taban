import { test, expect, Page } from '@playwright/test';
import { prisma, RUN as SRUN, createCompany, createUser, PASSWORD } from '../../security/helpers';

// Numune takibi ekranları: yeni numune (numara dağılımı), gönderim → stok, siparişe çevirme, aday → müşteri,
// liste filtreleri, rapor, cari ve ürün detayındaki bölüm, hammaddecide kg. Sahte veri.

async function fixtures(page: Page) {
  const RUN = `${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}`;
  const post = async (url: string, data: any) => {
    const r = await page.request.post(url, { data });
    expect(r.ok(), `${url} ${await r.text()}`).toBeTruthy();
    return r.json();
  };
  const customer = await post('/api/customers', { name: `Numune Müşteri ${RUN}`, currency: 'TRY' });
  const product = await post('/api/products', {
    name: `Numune Taban ${RUN}`, code: `NM${RUN}`, unitPrice: 10, currency: 'TRY', unit: 'çift', sizes: ['38', '39', '40'], colors: ['Siyah', 'Beyaz'],
  });
  await prisma.product.update({ where: { id: product.id }, data: { stock: 50 } });
  return { RUN, customer, product, post };
}

async function pick(page: Page, tid: string, text: string) {
  await page.getByTestId(`${tid}-search`).fill(text);
  await page.getByTestId(`${tid}-opt`).filter({ hasText: text }).first().click();
  await expect(page.getByTestId(`${tid}-chosen`)).toContainText(text);
}

const stockOf = async (id: string) => (await prisma.product.findUniqueOrThrow({ where: { id } })).stock;

test('tabancı: numaralı numune gönderilir, stok düşer, cari değişmez; siparişe çevrilir', async ({ page }) => {
  const { RUN, customer, product } = await fixtures(page);
  await page.goto('/samples');
  await page.getByTestId('samples-new').click();
  await expect(page).toHaveURL(/\/samples\/new$/);
  await pick(page, 'sample-customer', customer.name);
  await pick(page, 'sample-line-0-product', product.name);
  await page.getByTestId('sample-line-0-color').selectOption('Siyah');
  await page.getByTestId('sample-line-0-size-38').fill('2');
  await page.getByTestId('sample-line-0-size-39').fill('1');
  await expect(page.getByTestId('sample-total')).toContainText('3 çift');
  // Numara girildi: numarasız miktar kutusu gizlenir; ücretli kapalıyken fiyat sorulmaz
  await expect(page.getByTestId('sample-line-0-qty')).toHaveCount(0);
  await expect(page.getByTestId('sample-line-0-price')).toHaveCount(0);
  await expect(page.getByTestId('sample-deduct-stock')).toBeChecked();
  await expect(page.getByTestId('sample-charged')).not.toBeChecked();
  await page.getByTestId('sample-save-send').click();

  await expect(page).toHaveURL(/\/samples\/[^/]+$/);
  await expect(page.getByTestId('sample-status')).toHaveText('Müşteride');
  await expect(page.getByTestId('sample-stock-state')).toHaveText('Stoktan düşüldü');
  await expect(page.getByTestId('sample-items')).toContainText('38×2, 39×1');
  await expect(page.getByTestId('sample-detail-total')).toHaveText('3 çift');
  expect(await stockOf(product.id)).toBe(47);
  expect((await (await page.request.get(`/api/customers/${customer.id}`)).json()).balance).toBe(0);
  const sampleUrl = page.url();

  // Geri bildirim + beğenildi
  await page.getByTestId('sample-feedback').fill('Kalıp güzel, renk koyu');
  await page.getByTestId('sample-act-approve').click();
  await expect(page.getByTestId('sample-status')).toHaveText('Beğenildi');

  // Siparişe çevir: müşteri ve ürün (renkle) dolu gelir, adet girilir
  await page.getByTestId('sample-to-order').click();
  await expect(page).toHaveURL(/\/orders\/new\?sample=/);
  await expect(page.getByTestId('order-from-sample')).toBeVisible();
  await expect(page.getByTestId('order-customer-chosen')).toContainText(customer.name);
  await expect(page.getByTestId('order-product-0-chosen')).toContainText(`NM${RUN}`);
  await expect(page.getByTestId('order-color-0-Siyah')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('order-draft')).toHaveCount(0);
  await page.getByTestId('order-size-0-38').fill('20');
  await page.getByRole('button', { name: 'Siparişi Oluştur' }).click();
  await expect(page).toHaveURL(/\/orders\/[^/]+\?yeni=1$/);
  const orderId = new URL(page.url()).pathname.split('/').pop()!;

  await page.goto(sampleUrl);
  await expect(page.getByTestId('sample-status')).toHaveText('Siparişe döndü');
  await expect(page.getByTestId('sample-order')).toBeVisible();
  const s = await (await page.request.get(`${new URL(sampleUrl).pathname.replace('/samples/', '/api/samples/')}`)).json();
  expect(s.orderId).toBe(orderId);

  // Cari ve ürün detayında görünür
  await page.goto(`/customers/${customer.id}`);
  await expect(page.getByTestId('related-samples')).toContainText(s.no);
  await page.goto(`/products/${product.id}`);
  await expect(page.getByTestId('related-samples')).toContainText(customer.name);
});

test('aday: numune kaydı, Müşteriye çevir; liste filtreleri ve rapor', async ({ page }) => {
  const { RUN, customer, product, post } = await fixtures(page);
  const prospect = `Aday Firma ${RUN}`;
  await page.goto('/samples/new');
  await page.getByTestId('sample-recipient-prospect').click();
  await expect(page.getByTestId('sample-charged')).toBeDisabled();
  await page.getByTestId('sample-prospect-name').fill(prospect);
  await page.getByTestId('sample-prospect-phone').fill('05000000000');
  await page.getByTestId('sample-line-0-desc').fill('El yapımı deneme taban');
  await page.getByTestId('sample-line-0-qty').fill('2');
  await page.getByTestId('sample-save').click();
  await expect(page).toHaveURL(/\/samples\/[^/]+$/);
  await expect(page.getByTestId('sample-status')).toHaveText('Bekliyor');
  await expect(page.getByTestId('sample-to-order')).toHaveCount(0);
  page.once('dialog', d => d.accept(prospect));
  await page.getByTestId('sample-convert').click();
  await expect(page.getByTestId('sample-msg')).toHaveText('Aday müşteriye çevrildi');
  await expect(page.getByTestId('sample-customer')).toHaveText(prospect);
  await expect(page.getByTestId('sample-to-order')).toBeVisible();

  // Müşteri ve ürün filtresi
  await post('/api/samples', { customerId: customer.id, sendNow: true, items: [{ productId: product.id, quantity: 3 }] });
  await page.goto('/samples');
  await page.getByTestId('samples-tab-all').click();
  await pick(page, 'samples-f-customer', customer.name);
  await expect(page.getByTestId('sample-row')).toHaveCount(1);
  await expect(page.getByTestId('sample-qty')).toHaveText('3 çift');
  await page.getByTestId('samples-f-clear').click();
  await pick(page, 'samples-f-product', product.name);
  await expect(page.getByTestId('sample-row')).toHaveCount(1);
  await expect(page.getByTestId('sample-row')).toContainText(customer.name);
  await page.getByTestId('samples-f-clear').click();
  await page.getByTestId('samples-f-q').fill(prospect);
  await expect(page.getByTestId('sample-row')).toHaveCount(1);
  await expect(page.getByTestId('sample-prospect')).toHaveCount(0); // artık müşteri

  // Rapor: müşteri bazında, gönderilen 1, dönüş %0
  await page.goto('/raporlar');
  await page.locator('main a[href="/raporlar/numune"]').first().click();
  await expect(page).toHaveURL(/\/raporlar\/numune$/);
  const row = page.getByTestId('sample-report-row').filter({ hasText: customer.name });
  await expect(row).toHaveCount(1);
  await expect(row.getByTestId('sample-report-rate')).toHaveText('%0');
  await page.getByTestId('sample-report-group-product').click();
  await expect(page.getByTestId('sample-report-row').filter({ hasText: product.name })).toContainText('3 çift');
});

test('başka firmanın numunesi açılmaz', async ({ page }) => {
  const other = await createCompany('nmn-ui-b');
  const r = await other.owner.post('/api/samples', { data: { prospectName: 'Gizli', items: [{ description: 'X', quantity: 1 }] } });
  const s = await r.json();
  await page.goto(`/samples/${s.id}`);
  await expect(page.getByTestId('sample-not-found')).toBeVisible();
  expect((await page.request.get(`/api/samples/${s.id}`)).status()).toBe(404);
});

test('hammaddeci: numara alanı yok, 2,5 kg numune, stok kg düşer', async ({ browser }) => {
  const m = await createCompany('nmn-ui-m');
  await prisma.company.update({ where: { id: m.companyId }, data: { companyType: 'MATERIAL_SUPPLIER' } });
  const mat = await prisma.product.create({ data: { companyId: m.companyId, name: `PU Granül ${SRUN}`, unit: 'kg', stock: 10 } });
  const userEmail = await createUser(m.companyId, 'nmn-ui-m-owner', 'COMPANY_OWNER');
  const ctx = await browser.newContext({ storageState: { cookies: [], origins: [] } });
  await ctx.addInitScript(() => { try { localStorage.setItem('whats_new_v20260510', '1'); } catch {} });
  const page = await ctx.newPage();
  await page.goto('/login');
  await page.getByPlaceholder('ornek@firma.com').fill(userEmail);
  await page.getByPlaceholder('••••••••').fill(PASSWORD);
  await page.getByRole('button', { name: /giriş|login/i }).click();
  await expect(page).toHaveURL(/dashboard/, { timeout: 20000 });

  await page.goto('/samples/new');
  await page.getByTestId('sample-recipient-prospect').click();
  await page.getByTestId('sample-prospect-name').fill('Kg Aday');
  await pick(page, 'sample-line-0-product', mat.name);
  await expect(page.locator('[data-testid^="sample-line-0-size-"]')).toHaveCount(0);
  await expect(page.getByTestId('sample-line-0-color')).toHaveCount(0);
  await page.getByTestId('sample-line-0-qty').click();
  await page.keyboard.type('2,5');
  await expect(page.getByTestId('sample-total')).toContainText('2,5 kg');
  await page.getByTestId('sample-save-send').click();
  await expect(page).toHaveURL(/\/samples\/[^/]+$/);
  await expect(page.getByTestId('sample-detail-total')).toHaveText('2,5 kg');
  expect(await stockOf(mat.id)).toBe(7.5);
  await ctx.close();
});
