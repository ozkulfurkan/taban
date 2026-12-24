import { readFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import * as XLSX from 'xlsx';
import { prisma, createCompany, createUser, cleanup, PASSWORD } from '../../security/helpers';

// G-89: Müşteri satış ve kârlılığı ekranı: sekmeler, ürün ayrıntısı, arama ve Excel.
test.afterAll(async () => { await cleanup(); });

for (const width of [1440, 390]) {
  test(`müşteri raporu ${width}px`, async ({ browser }) => {
    const { companyId } = await createCompany(`mus-ui-${width}`);
    const p = await prisma.product.create({ data: { companyId, name: 'Taban', unit: 'çift', currency: 'TRY', unitPrice: 100, laborCostPerPair: 40, laborCurrency: 'TRY', koliCurrency: 'TRY', trackStock: false } });
    const [az, birak] = await Promise.all(['Azalan Kundura Sanayi ve Ticaret Limited Şirketi', 'Bırakan Ltd'].map(name => prisma.customer.create({ data: { companyId, name, currency: 'TRY' } })));
    const sell = (customerId: string, date: string, quantity: number) => prisma.invoice.create({ data: { companyId, customerId, invoiceNo: `U-${customerId}-${date}`, date: new Date(`${date}T09:00:00Z`), currency: 'TRY', subtotal: quantity * 100, vatRate: 20, vatAmount: quantity * 20, total: quantity * 120,
      items: { create: [{ productId: p.id, description: 'Taban', unit: 'çift', quantity, unitPrice: 100, total: quantity * 100 }] } } });
    await sell(az.id, '2026-04-10', 50); await sell(birak.id, '2026-04-11', 5); await sell(az.id, '2026-05-10', 10);
    const mail = await createUser(companyId, `mus-ui-k-${width}`, 'VIEWER', ['reports', 'customers']);
    const ctx = await browser.newContext({ storageState: { cookies: [], origins: [] }, viewport: { width, height: 844 }, acceptDownloads: true, locale: 'tr-TR' });
    const page = await ctx.newPage();
    await page.addInitScript(() => localStorage.setItem('whats_new_v20260510', '1'));
    await page.goto('/login');
    await page.locator('input[type="email"]').fill(mail);
    await page.locator('input[type="password"]').fill(PASSWORD);
    await page.locator('button[type="submit"]').click();
    await expect(page).not.toHaveURL(/login/);
    await page.goto('/raporlar');
    await page.getByTestId('report-customer-sales').getByRole('link').click();
    await page.getByRole('button', { name: 'Özel' }).click();
    await page.getByTestId('report-from').fill('2026-05-01');
    await page.getByTestId('report-to').fill('2026-05-31');
    await expect(page.getByTestId('total-net')).toHaveText('1.000,00 TL');
    await expect(page.getByTestId('total-profit')).toHaveText('600,00 TL');
    const list = page.getByTestId(width > 1000 ? 'customer-table' : 'customer-cards');
    await expect(list).toContainText('Azalan Kundura');
    await expect(list).not.toContainText('Bırakan');
    await list.getByTestId(`customer-open-${az.id}`).click();
    await expect(list.getByTestId('customer-products')).toContainText('Kâr 600,00 TL');
    await page.getByTestId('customer-tab-down').click();
    await expect(list).toContainText('-80%');
    await page.getByTestId('customer-tab-lost').click();
    await expect(list).toContainText('Bırakan Ltd');
    await expect(list).toContainText('11.04.2026');
    await page.getByTestId('customer-search').fill('yok böyle');
    await expect(page.getByTestId('customer-empty')).toContainText('Aramanıza uyan');
    await page.getByTestId('customer-search').fill('');
    await page.getByTestId('customer-tab-all').click();
    const [dl] = await Promise.all([page.waitForEvent('download'), page.getByTestId('customer-excel').click()]);
    const x = XLSX.utils.sheet_to_json<any[]>(XLSX.read(readFileSync((await dl.path())!)).Sheets['Müşteriler'], { header: 1 });
    expect(x[1].slice(0, 8)).toEqual(['Azalan Kundura Sanayi ve Ticaret Limited Şirketi', 1000, 100, 5000, -80, 1, '10.05.2026', 600]);
    expect(await page.evaluate('document.documentElement.scrollWidth <= window.innerWidth')).toBe(true);
    await ctx.close();
  });
}
