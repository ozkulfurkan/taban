import { test, expect } from '@playwright/test';

// G-85: liste, açılan belgeler, vadesiz bölüm ve düzenlenebilir WhatsApp hatırlatması.
const day = (n: number) => new Date(Date.now() + n * 86_400_000 + 3 * 3_600_000).toISOString().slice(0, 10);
const RUN = Date.now().toString(36);

for (const width of [1280, 390]) {
  test(`geciken alacaklar ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    const post = async (u: string, data: any) => { const r = await page.request.post(u, { data }); expect(r.ok(), await r.text()).toBeTruthy(); return r.json(); };
    const name = `Geciken ${width} ${RUN}`;
    const c = await post('/api/customers', { name, currency: 'TRY', phone: '0532 111 22 33' });
    const mk = (n: number, date: number, dueDate: string | null) => post('/api/invoices', { customerId: c.id, vatRate: 0, date: day(date), dueDate, items: [{ description: 'Kalem', quantity: 1, unitPrice: n }] });
    const inv = await mk(1000, -60, day(-30));
    await mk(250, -12, null);
    await post('/api/payments', { customerId: c.id, amount: 400, method: 'Nakit', date: day(0) });

    await page.goto('/dashboard');
    await page.getByTestId('dashboard-overdue').click();
    await page.getByTestId('overdue-search').fill(name);
    const late = page.getByTestId('overdue-late').getByTestId(`overdue-row-${c.id}`);
    await expect(late).toContainText('600,00 TRY');
    await expect(late).toContainText('En eskisi 30 gün gecikti');
    await expect(late).toContainText('Bakiye 850,00');
    await late.getByRole('button', { expanded: false }).click();
    await expect(late.getByTestId('overdue-docs')).toContainText('Toplamı 1.000,00');
    await expect(late.getByRole('link', { name: inv.invoiceNo })).toHaveAttribute('href', `/invoices/${inv.id}`);
    await expect(page.getByTestId('overdue-nodue').getByTestId(`overdue-row-${c.id}`)).toContainText('En eskisi 12 gündür açık');
    expect(await page.evaluate('document.documentElement.scrollWidth <= innerWidth')).toBe(true);

    // Link yalnız "hatırlat" ile oluşur; metin düzenlenebilir
    const link = async () => (await (await page.request.get(`/api/statement-links?customerId=${c.id}`)).json()).link;
    expect(await link()).toBeNull();
    await late.getByTestId('overdue-remind').click();
    await expect(page.getByTestId('remind-text')).toHaveValue(/vadesi geçmiş 600,00 TRY ödeme görünüyor \(30 gün\)/);
    const l = await link();
    await expect(page.getByTestId('remind-text')).toHaveValue(new RegExp(l.url.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
    await page.getByTestId('remind-text').fill('Merhaba, ödemeyi hatırlatırız.');
    await expect(page.getByTestId('remind-send')).toHaveAttribute('href', `https://wa.me/905321112233?text=${encodeURIComponent('Merhaba, ödemeyi hatırlatırız.')}`);
  });
}
