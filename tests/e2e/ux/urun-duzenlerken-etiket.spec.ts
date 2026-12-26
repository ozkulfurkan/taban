import { test, expect, type Page, type Browser } from '@playwright/test';
import { prisma, createCompany, createUser, loggedIn, cleanup } from '../../security/helpers';

// G-93: ürün düzenlenirken etiket düğmesi görünür; yazdırma yarım kalan düzenlemeyi silmez, Kaydet eklenen stoğu geri almaz.
test.afterAll(async () => { await cleanup(); });

const SIZES = [['masaüstü', { width: 1440, height: 900 }], ['telefon', { width: 390, height: 844 }]] as const;
async function firm(name: string, companyType: 'MATERIAL_SUPPLIER' | 'SOLE_MANUFACTURER') {
  const c = await createCompany(name);
  await prisma.company.update({ where: { id: c.companyId }, data: { companyType } });
  const product = await prisma.product.create({ data: { companyId: c.companyId, name: 'TPU Granül', code: 'T3385', unit: 'kg', stock: 50, unitPrice: 2 } });
  return { ...c, product, api: await loggedIn(c.ownerEmail) };
}
async function open(browser: Browser, api: { storageState(): Promise<any> }, viewport: { width: number; height: number }) {
  const ctx = await browser.newContext({ storageState: await api.storageState(), viewport });
  await ctx.addInitScript(() => { localStorage.setItem('whats_new_v20260510', '1'); window.print = () => {}; });
  return { ctx, page: await ctx.newPage() };
}
const stockOf = async (id: string) => (await prisma.product.findUniqueOrThrow({ where: { id } })).stock;
const field = (page: Page, label: string) => page.locator('div.flex.items-center').filter({ has: page.getByText(label, { exact: true }) }).locator('input').first();
// Renk alanının da "Ekle" düğmesi var: Stok Yönetimi'ndeki
const stockBy = async (page: Page, qty: string, name: 'Ekle' | 'Çıkar') => {
  const box = page.locator('div.space-y-2').filter({ has: page.getByPlaceholder('Miktar', { exact: true }) }).last();
  await box.getByPlaceholder('Miktar', { exact: true }).fill(qty);
  await box.getByRole('button', { name, exact: true }).click();
};
const save = async (page: Page) => {
  await page.getByRole('button', { name: 'Kaydet', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Düzenle', exact: true })).toBeVisible();
};


for (const [name, viewport] of SIZES) {
  test(`barkod: düzenlerken yazdırma formu silmez, stok doğru kalır (${name})`, async ({ browser }) => {
    const f = await firm(`g93-brk-${viewport.width}`, 'MATERIAL_SUPPLIER');
    const { ctx, page } = await open(browser, f.api, viewport);
    // Listeden girilince sayfa düzenleme modunda açılır
    await page.goto('/products');
    await page.locator('a:visible, tr:visible').filter({ hasText: 'TPU Granül' }).first().click();
    await expect(page).toHaveURL(/edit=true/);
    await expect(page.getByRole('button', { name: 'Kaydet', exact: true })).toBeVisible();
    if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/g93-head-${viewport.width}.png` });
    await field(page, 'Ürün Adı').fill('TPU Granül Yeni');
    await field(page, 'Stok').fill('55'); // kullanıcının kendi +5 düzeltmesi
    await page.getByRole('button', { name: 'Barkod yazdır' }).click();
    if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/g93-modal-${viewport.width}.png` });
    await page.locator('label:has-text("Paket Miktarı") + input').fill('25');
    await page.locator('label:has-text("Kaç Etiket") + input').fill('2');
    const popup = page.waitForEvent('popup');
    await page.getByRole('button', { name: 'Yazdır', exact: true }).click();
    await expect((await popup).locator('body')).toContainText('TPU Granül');
    await expect(page.getByTestId('product-stock')).toContainText('100');
    await expect(field(page, 'Ürün Adı')).toHaveValue('TPU Granül Yeni');
    await expect(field(page, 'Stok')).toHaveValue('105');
    await stockBy(page, '10', 'Çıkar');
    await expect(field(page, 'Stok')).toHaveValue('95');
    expect(await page.evaluate('document.documentElement.scrollWidth - document.documentElement.clientWidth')).toBeLessThanOrEqual(1);
    if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/g93-edit-${viewport.width}.png` });
    await save(page);
    expect(await prisma.product.findUniqueOrThrow({ where: { id: f.product.id } })).toMatchObject({ name: 'TPU Granül Yeni', stock: 95 });
    await expect(page.getByRole('button', { name: 'Barkod yazdır' })).toBeVisible();
    // Kayıttan sonra yeniden düzenleyip kaydetmek stoğu değiştirmez
    await stockBy(page, '5', 'Ekle');
    await expect(page.getByTestId('product-stock')).toContainText('100');
    await page.getByRole('button', { name: 'Düzenle', exact: true }).click();
    await save(page);
    expect(await stockOf(f.product.id)).toBe(100);
    await ctx.close();
  });
}

test('barkod: stok eklenemezse etiket basılmaz, neden yazar; Vazgeç stoğu geri almaz', async ({ browser }) => {
  const f = await firm('g93-hata', 'MATERIAL_SUPPLIER');
  const { ctx, page } = await open(browser, f.api, SIZES[0][1]);
  await page.goto(`/products/${f.product.id}?edit=true`);
  await stockBy(page, '100', 'Ekle');
  await expect(page.getByTestId('product-stock')).toContainText('150');
  await page.route('**/api/barcode/stock-entry', r => r.fulfill({ status: 400, contentType: 'application/json', body: '{"error":"Depo bulunamadı"}' }));
  await page.getByRole('button', { name: 'Barkod yazdır' }).click();
  await page.getByRole('button', { name: 'Yazdır', exact: true }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Depo bulunamadı' })).toBeVisible();
  await expect.poll(() => ctx.pages().length).toBe(1);
  await page.locator('.fixed').getByRole('button', { name: 'Vazgeç' }).click();
  await page.getByRole('button', { name: 'Vazgeç' }).click();
  await expect(page.getByTestId('product-stock')).toContainText('150');
  expect(await stockOf(f.product.id)).toBe(150);
  await ctx.close();
});

test('koli etiketi: reçeteli firmada düzenlerken de basılır, form silinmez', async ({ browser }) => {
  const f = await firm('g93-koli', 'SOLE_MANUFACTURER');
  await prisma.product.update({ where: { id: f.product.id }, data: { unit: 'çift', sizes: ['38', '39'] } });
  const { ctx, page } = await open(browser, f.api, SIZES[1][1]);
  await page.goto(`/products/${f.product.id}?edit=true`);
  await field(page, 'Ürün Adı').fill('Taban Yeni');
  await page.getByTestId('koli-open').click();
  const modal = page.getByTestId('koli-modal');
  await modal.locator('table input, input[inputmode]').first().fill('12');
  await modal.getByRole('button', { name: 'Etiketleri yazdır' }).click();
  await expect(modal).toHaveCount(0);
  await expect(page.getByTestId('product-stock')).toContainText('62');
  await expect(field(page, 'Ürün Adı')).toHaveValue('Taban Yeni');
  await save(page);
  expect(await prisma.product.findUniqueOrThrow({ where: { id: f.product.id } })).toMatchObject({ name: 'Taban Yeni', stock: 62 });
  await ctx.close();
});

test('menü: hammaddeci Ürünler altından Hammaddeler sayfasını açar; izinsiz kullanıcı görmez', async ({ browser }) => {
  const f = await firm('g93-menu', 'MATERIAL_SUPPLIER');
  await prisma.material.create({ data: { companyId: f.companyId, name: 'Polyol', pricePerKg: 3, currency: 'USD', stock: 40 } });
  const { ctx, page } = await open(browser, f.api, SIZES[0][1]);
  await page.goto('/dashboard');
  await page.getByTestId('nav-group-production').click();
  await page.getByRole('link', { name: 'Hammaddeler', exact: true }).click();
  await expect(page).toHaveURL(/\/materials$/);
  await expect(page.getByText('Polyol')).toBeVisible();
  if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/g93-menu.png` });
  await ctx.close();
  const mail = await createUser(f.companyId, 'g93-menu-k', 'EDITOR', ['dashboard', 'products', 'customers']);
  const k = await open(browser, await loggedIn(mail), SIZES[0][1]);
  await k.page.goto('/products');
  await expect(k.page.getByRole('link', { name: 'Ürünler', exact: true }).first()).toBeVisible();
  await expect(k.page.getByRole('link', { name: 'Hammaddeler', exact: true })).toHaveCount(0);
  await k.ctx.close();
});
