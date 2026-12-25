import { test, expect } from '@playwright/test';
import { prisma, createCompany, cleanup } from '../../security/helpers';

// G-92: listede açılan satış / alış satırında kalemler KDV hariçtir; ara toplam + KDV = üst satırdaki tutar.
test.afterAll(async () => { await cleanup(); });

for (const [name, viewport] of [['masaüstü', { width: 1440, height: 900 }], ['telefon', { width: 390, height: 844 }]] as const) {
  test(`açılan satırın toplamı üst satırla aynı (${name})`, async ({ browser }) => {
    const c = await createCompany(`kalem-${viewport.width}`);
    const customer = await prisma.customer.create({ data: { companyId: c.companyId, name: 'Kalem Müşteri', currency: 'EUR' } });
    const supplier = await prisma.supplier.create({ data: { companyId: c.companyId, name: 'Kalem Tedarikçi', currency: 'EUR' } });
    const product = await prisma.product.create({ data: { companyId: c.companyId, name: 'TPU Granül', code: 'T3385' } });
    const sale = await c.owner.post('/api/invoices', { data: { customerId: customer.id, currency: 'EUR', vatRate: 20, items: [{ productId: product.id, description: 'TPU Granül', quantity: 800, unitPrice: 2.66667 }] } });
    expect(sale.ok(), await sale.text()).toBeTruthy();
    const buy = await c.owner.post('/api/purchases', { data: { supplierId: supplier.id, currency: 'EUR', vatRate: 20, items: [{ productId: product.id, qty: 800, unitPrice: 2.66667 }] } });
    expect(buy.ok(), await buy.text()).toBeTruthy();

    const ctx = await browser.newContext({ storageState: await c.owner.storageState(), viewport });
    await ctx.addInitScript(() => localStorage.setItem('whats_new_v20260510', '1'));
    const page = await ctx.newPage();
    // Telefonda Satışlar / Alışlar listesi karttır, satır açılmaz
    for (const path of [`/customers/${customer.id}`, `/suppliers/${supplier.id}`, ...(viewport.width > 600 ? ['/invoices', '/purchases'] : [])]) {
      await page.goto(path);
      const row = page.locator('tbody tr:visible').filter({ hasText: /2\.560,0\d/ }).first();
      await row.click();
      const table = page.locator('table').filter({ has: page.getByTestId('line-totals') }).last();
      await expect(table, path).toContainText('Tutar (KDV Hariç)');
      await expect(table, path).toContainText('TPU Granül');
      await expect(table, path).toContainText('2,6667');
      await expect(page.getByText('KDV Dahil'), path).toHaveCount(0);
      const amounts = (await page.getByTestId('line-totals').locator('td:last-child').allInnerTexts()).map(t => Number(t.replace(/[^\d,-]/g, '').replace(',', '.')));
      expect(amounts, path).toHaveLength(3);
      expect(amounts[0] + amounts[1], path).toBeCloseTo(amounts[2], 2);
      expect((await row.innerText()).replace(/\s/g, ''), path).toContain(amounts[2].toLocaleString('tr-TR', { minimumFractionDigits: 2 }));
      await expect(page.getByTestId('line-totals'), path).toContainText('KDV (%20)');
      expect(await page.evaluate('document.documentElement.scrollWidth - document.documentElement.clientWidth'), `${path} yatay taşma`).toBeLessThanOrEqual(1);
      if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/g92-${viewport.width}-${path.split('/')[1]}.png` });
    }
    await ctx.close();
  });
}
