import { test, expect } from '@playwright/test';
import { prisma, RUN, createCompany, cleanup } from '../../security/helpers';

// Ekstre linki sade açılır: bakiye, satışlar, iadeler, ödemeler; ayrıntılı ekstre düğmeyle.

let token: string;
const day = (n: number) => new Date(Date.now() - n * 86400_000);

test.beforeAll(async () => {
  const A = await createCompany('ekstre-sade');
  await prisma.company.update({ where: { id: A.companyId }, data: { phone: '0212 555 00 00', address: 'Test Mah. Uzun Sokak No 1 Kat 2 İstanbul' } });
  const cus = await (await A.owner.post('/api/customers', { data: { name: `Sade Ayakkabı ${RUN}`, currency: 'USD' } })).json();
  const base = { companyId: A.companyId, customerId: cus.id };
  for (let i = 0; i < 12; i++) {
    await prisma.invoice.create({ data: {
      ...base, invoiceNo: `SD-${RUN}-${i}`, date: day(i * 40 + 1), currency: 'USD', subtotal: 100, vatRate: 20, vatAmount: 20, total: 120,
      items: { create: [{ description: 'Poli Taban Siyah', quantity: 1250, unit: 'çift', unitPrice: 0.08, total: 100 }] },
    } });
  }
  await prisma.invoice.create({ data: { ...base, invoiceNo: `IADE-${RUN}`, isReturn: true, date: day(3), currency: 'USD', subtotal: 40, total: 40 } });
  await prisma.payment.create({ data: { ...base, type: 'RECEIVED', date: day(2), amount: 300, currency: 'USD', originalAmount: 12000, originalCurrency: 'TRY', exchangeRate: 40, method: 'Kredi Kartı' } });
  await prisma.cek.create({ data: { ...base, borclu: 'Test', seriNo: '778899', vadesi: new Date('2027-03-01T09:00:00Z'), tutar: 8000, currency: 'TRY', customerAmount: 200, customerCurrency: 'USD', islemTarihi: day(1) } });
  token = (await (await A.owner.post('/api/statement-links', { data: { customerId: cus.id } })).json()).link.url.split('/ekstre/')[1];
});
test.afterAll(async () => { await cleanup(); });

for (const width of [390, 1440]) {
  test(`sade ekstre ${width} px`, async ({ browser }, info) => {
    const ctx = await browser.newContext({ storageState: { cookies: [], origins: [] }, viewport: { width, height: 844 }, deviceScaleFactor: 2 });
    const p = await ctx.newPage();
    await p.goto(`/ekstre/${token}`);
    // 12 × 120 − 40 iade − 300 ödeme − 200 çek
    await expect(p.getByTestId('statement-balance')).toHaveText('900,00 USD');
    await expect(p.getByTestId('statement-balance-note')).toHaveText('Firmaya borcunuz');
    await expect(p.getByTestId('statement-cheques')).toContainText('200,00 USD');

    const sales = p.getByTestId('statement-sales'), rows = sales.getByTestId('statement-row');
    await expect(rows).toHaveCount(10);
    await expect(rows.first()).toContainText(`SD-${RUN}-0`);
    await rows.first().click();
    const items = sales.getByTestId('statement-items');
    await expect(items).toContainText('1.250 çift × Poli Taban Siyah');
    await expect(items).toContainText('Tutar (KDV Hariç)');
    await expect(items.getByText('KDV (%20)')).toBeVisible();
    await expect(items).toContainText('120,00 USD');
    await p.screenshot({ path: info.outputPath(`sade-${width}.png`), fullPage: true });
    // Başka satır açılınca önceki kapanır
    await rows.nth(1).click();
    await expect(items).toHaveCount(1);
    await sales.getByRole('button', { name: 'Tümünü göster (12)' }).click();
    await expect(rows).toHaveCount(12);

    const pays = p.getByTestId('statement-payments').getByTestId('statement-row');
    await expect(pays.nth(0)).toContainText('Vade 01.03.2027');
    await expect(pays.nth(0)).toContainText('8.000,00 TL');
    await expect(pays.nth(1)).toContainText('Kredi Kartı');
    await expect(pays.nth(1)).toContainText('12.000,00 TL');
    await expect(pays.nth(1)).toContainText('= 300,00 USD');
    await expect(p.getByTestId('statement-returns')).toContainText('40,00 USD');
    await expect(p.getByTestId('statement-other')).toHaveCount(0);
    await sales.getByRole('button', { name: 'Önceki satışlar' }).click();
    await expect(rows).toHaveCount(0);
    expect(await p.evaluate('document.documentElement.scrollWidth - window.innerWidth')).toBeLessThanOrEqual(0);

    const dl = p.waitForEvent('download');
    await p.getByRole('button', { name: 'PDF indir' }).click();
    expect((await dl).suggestedFilename()).toMatch(/\.pdf$/);

    // Ayrıntılı ekstre: devreden bakiye ve aynı son bakiye; telefonun geri tuşu sade sayfaya döner
    await p.getByTestId('statement-detail-link').click();
    await expect(p.getByText('Devreden bakiye').filter({ visible: true })).toBeVisible();
    await expect(p.getByTestId('statement-balance')).toHaveText('900,00 USD');
    await p.screenshot({ path: info.outputPath(`ayrintili-${width}.png`) });
    expect(await p.evaluate('document.documentElement.scrollWidth - window.innerWidth')).toBeLessThanOrEqual(0);
    await p.goBack();
    await expect(p.getByTestId('statement-sales')).toBeVisible();
    await ctx.close();
  });
}
