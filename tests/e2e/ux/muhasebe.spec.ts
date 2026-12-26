import { readFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { unzipSync, strFromU8 } from 'fflate';
import * as XLSX from 'xlsx';
import { prisma, createCompany, createUser, cleanup, PASSWORD } from '../../security/helpers';

// G-88: muhasebeci yalnız kendi sayfasını görür; ZIP indirilir, Excel toplamları kayıtlarla aynıdır, inmeyen belge açıkça yazar.
test.afterAll(async () => { await cleanup(); });

for (const width of [1280, 390]) {
  test(`muhasebeci dosyası ${width}px`, async ({ browser }) => {
    const { companyId } = await createCompany(`muh-ui-${width}`);
    const cust = await prisma.customer.create({ data: { companyId, name: 'Örnek Müşteri', currency: 'TRY' } });
    const month = new Date(Date.UTC(new Date().getUTCFullYear(), new Date(Date.now() + 3 * 3_600_000).getUTCMonth() - 1, 15, 9));
    const ids: string[] = [];
    for (let i = 1; i <= 6; i++) {
      const inv = await prisma.invoice.create({ data: { companyId, customerId: cust.id, invoiceNo: `S-${i}`, date: month, currency: i === 6 ? 'USD' : 'TRY', subtotal: 100.1, vatRate: 20, vatAmount: 20.02, total: 120.12 } });
      if (i < 6) ids.push((await prisma.eDocument.create({ data: { companyId, kind: 'EARSIV', profile: 'EARSIVFATURA', invoiceId: inv.id, uuid: `${companyId}-${i}`, documentNo: `ARS${i}`, status: i === 5 ? 'CANCELLED' : 'SENT' } })).id);
    }
    const mail = await createUser(companyId, `muh-kul-${width}`, 'VIEWER', ['accountant']);
    const ctx = await browser.newContext({ storageState: { cookies: [], origins: [] }, viewport: { width, height: 844 }, acceptDownloads: true, locale: 'tr-TR' });
    const page = await ctx.newPage();
    const zipOf = async () => {
      const [dl] = await Promise.all([page.waitForEvent('download'), page.getByTestId('accountant-download').click()]);
      expect(dl.suggestedFilename()).toMatch(/^muhasebe-20\d{2}-\d{2}-.+\.zip$/);
      return unzipSync(new Uint8Array(readFileSync((await dl.path())!)));
    };
    // Giriş sonrası doğrudan kendi sayfası; "+ Yeni" yok
    await page.addInitScript(() => localStorage.setItem('whats_new_v20260510', '1'));
    await page.goto('/login');
    await page.locator('input[type="email"]').fill(mail);
    await page.locator('input[type="password"]').fill(PASSWORD);
    await page.locator('button[type="submit"]').click();
    await expect(page).toHaveURL(/\/muhasebe$/);
    await expect(page.getByTestId('accountant-sales')).toContainText('600,60');
    await expect(page.getByTestId('accountant-no-edoc')).toContainText('1 satış');
    await expect(page.getByTestId('quick-new')).toHaveCount(0);
    expect(await page.evaluate('document.documentElement.scrollWidth <= window.innerWidth')).toBe(true);

    await page.getByTestId('accountant-pdf').check();
    const full = await zipOf();
    await expect(page.getByTestId('accountant-result')).toContainText('10 belge dosyası');
    await expect(page.getByTestId('accountant-missing')).toHaveCount(0);
    expect(Object.keys(full).filter(k => k.endsWith('.xml')).sort()).toEqual(['ARS1', 'ARS2', 'ARS3', 'ARS4', 'İptal ve red/ARS5'].map(n => `Giden belgeler/${n}.xml`).sort());
    const wb = XLSX.read(full[Object.keys(full).find(k => k.endsWith('.xlsx'))!]);
    const totals = XLSX.utils.sheet_to_json<any[]>(wb.Sheets['Satışlar'], { header: 1 }).filter(r => String(r[0]).startsWith('Toplam'));
    const db = await prisma.invoice.aggregate({ where: { companyId, currency: 'TRY' }, _sum: { subtotal: true, vatAmount: true, total: true } });
    expect(totals.map(r => [r[7], r[8], r[10], r[12]])).toEqual([['TRY', 500.5, 100.1, 600.6], ['USD', 100.1, 20.02, 120.12]]);
    expect(db._sum.total).toBeCloseTo(600.6, 6);

    // Bir belge hiç inmez, biri ilk denemede hata verip ikincide iner
    let flaky = 0;
    await page.route(`**/api/accountant/document?*${ids[0]}*`, r => r.fulfill({ status: 502, json: { error: 'XML alınamadı: deneme' } }));
    await page.route(`**/api/accountant/document?*${ids[1]}*`, r => (flaky++ ? r.continue() : r.abort()));
    await page.getByTestId('accountant-pdf').uncheck();
    const part = await zipOf();
    await expect(page.getByTestId('accountant-missing')).toContainText('ARS1 (XML): XML alınamadı: deneme');
    expect(Object.keys(part).filter(k => k.endsWith('.xml'))).toHaveLength(4);
    expect(strFromU8(part['İNDİRİLEMEYEN BELGELER.txt'])).toContain('ARS1');

    // Başka sayfaya giremez
    await page.goto('/invoices');
    await expect(page).toHaveURL(/\/yetkisiz/);
    await expect(page.locator('a[href="/muhasebe"]').first()).toBeVisible();
    await ctx.close();
  });
}
