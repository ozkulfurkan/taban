import { test, expect, Page } from '@playwright/test';
import { PrismaClient } from '@prisma/client';

// Çok parçalı üründe (ürün kartında 1.RENK, 2.RENK parçaları) renk her parça için ayrı seçilir:
// sipariş → sevk fişi → satış faturası aynı "1.RENK: Siyah / 2.RENK: Beyaz" metnini taşır. Numunede listede olmayan renk elle yazılabilir.

const prisma = new PrismaClient();
test.afterAll(async () => { await prisma.$disconnect(); });

async function fixtures(page: Page) {
  const RUN = `${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}`;
  const post = async (url: string, data: any) => {
    const r = await page.request.post(url, { data });
    expect(r.ok(), `${url} ${await r.text()}`).toBeTruthy();
    return r.json();
  };
  const customer = await post('/api/customers', { name: `Parça Renk ${RUN}`, currency: 'TRY' });
  const product = await post('/api/products', {
    name: `İki Renk Taban ${RUN}`, code: `PR${RUN}`, unitPrice: 10, currency: 'TRY', unit: 'çift', sizes: ['38', '39'], colors: ['Siyah', 'Beyaz'],
  });
  // Maliyet hesabındaki parça listesi (ürün kartı): iki renkli taban
  await prisma.productPart.createMany({ data: [
    { productId: product.id, name: '1.RENK', gramsPerPiece: 150, sortOrder: 0 },
    { productId: product.id, name: '2.RENK', gramsPerPiece: 50, sortOrder: 1 },
  ] });
  return { RUN, customer, product };
}

async function pick(page: Page, tid: string, text: string) {
  await page.getByTestId(`${tid}-search`).fill(text);
  await page.getByTestId(`${tid}-opt`).filter({ hasText: text }).first().click();
}

test('sipariş, sevk fişi ve satış faturası: her parçanın rengi ayrı', async ({ page }) => {
  const f = await fixtures(page);
  const COLOR = '1.RENK: Siyah / 2.RENK: Beyaz';

  // Sipariş: iki parça, iki ayrı renk sırası
  await page.addInitScript(() => { try { localStorage.removeItem('order-draft-v1'); } catch {} });
  await page.goto('/orders/new');
  await pick(page, 'order-customer', f.customer.name);
  await pick(page, 'order-product-0', `PR${f.RUN}`);
  await expect(page.getByTestId('order-color-0-0-label')).toHaveText('1.RENK');
  await expect(page.getByTestId('order-color-0-1-label')).toHaveText('2.RENK');
  await page.getByTestId('order-color-0-0-Siyah').click();
  await page.getByTestId('order-color-0-1-Beyaz').click();
  await expect(page.getByTestId('order-color-0-1-Beyaz')).toHaveAttribute('aria-pressed', 'true');
  await page.getByTestId('order-size-0-38').fill('12');
  await page.getByRole('button', { name: 'Siparişi Oluştur' }).click();
  await expect(page).toHaveURL(/\/orders\/[^/]+\?yeni=1$/);
  const orderId = new URL(page.url()).pathname.split('/').pop()!;
  const order = await prisma.soleOrder.findUniqueOrThrow({ where: { id: orderId } });
  expect(order.color).toBe(COLOR);

  // Sevk fişi: renk parça parça dolu gelir; 2. parça değiştirilir
  await page.addInitScript(() => { (window as any).print = () => {}; });
  await page.goto(`/sevkiyat/yeni?orderId=${orderId}`);
  await expect(page.getByTestId('sv-color-0')).toHaveValue('Siyah');
  await expect(page.getByTestId('sv-color-1')).toHaveValue('Beyaz');
  await page.getByTestId('sv-color-1').fill('Kahve');
  await page.getByTestId(`sv-size-${order.orderNo}-0-all`).click();
  await page.getByTestId('sv-save').click();
  await page.getByTestId('ship-confirm-yes').click();
  await expect(page).toHaveURL(/\/sevkiyat\/[^/?]+\?yeni=1/);
  const html = (await page.getByTestId('dispatch-preview-frame').getAttribute('srcdoc'))!;
  expect(html).toContain('1.RENK: Siyah / 2.RENK: Kahve');
  await page.getByTestId('dispatch-preview-close').click();

  // Satış faturası: kalem açıklamasında aynı renk; kalem penceresinde parça parça görünür
  const inv = await prisma.invoice.findFirstOrThrow({ where: { customerId: f.customer.id }, include: { items: true }, orderBy: { createdAt: 'desc' } });
  expect(inv.items[0].description).toContain('1.RENK: Siyah / 2.RENK: Kahve');
  await page.goto(`/invoices/${inv.id}`);
  await expect(page.getByText('2.RENK: Kahve').first()).toBeVisible();
  await page.getByTestId('invoice-more').click();
  await page.getByTestId('invoice-edit').click();
  await expect(page).toHaveURL(new RegExp(`/invoices/${inv.id}/edit`));
  await page.getByTitle('Detay (iskonto, açıklama)').first().click();
  await expect(page.getByTestId('line-color')).toBeVisible();
  await expect(page.getByTestId('line-color-0-Siyah')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('line-color-1-other')).toHaveValue('Kahve');
});

test('numune: listede olmayan renk elle yazılır; çok parçalı üründe parça parça', async ({ page }) => {
  const f = await fixtures(page);
  const single = await (await page.request.post('/api/products', {
    data: { name: `Tek Renk Taban ${f.RUN}`, code: `TR${f.RUN}`, unit: 'çift', sizes: ['38'], colors: ['Siyah', 'Beyaz'] },
  })).json();

  await page.goto('/samples/new');
  await pick(page, 'sample-customer', f.customer.name);
  await pick(page, 'sample-line-0-product', single.name);
  await page.getByTestId('sample-line-0-color-other').fill('Lacivert');
  await page.getByTestId('sample-line-0-size-38').fill('1');
  await page.getByTestId('sample-add-line').click();
  await pick(page, 'sample-line-1-product', f.product.name);
  await page.getByTestId('sample-line-1-color-0-Beyaz').click();
  await page.getByTestId('sample-line-1-color-1-other').fill('Bej');
  await page.getByTestId('sample-line-1-size-38').fill('2');
  await page.getByTestId('sample-save').click();
  await expect(page).toHaveURL(/\/samples\/(?!new)[^/]+$/);
  const id = new URL(page.url()).pathname.split('/').pop()!;
  const items = await prisma.sampleItem.findMany({ where: { sampleId: id }, orderBy: { description: 'desc' } });
  expect(items.map(i => i.color).sort()).toEqual(['1.RENK: Beyaz / 2.RENK: Bej', 'Lacivert']);
});
