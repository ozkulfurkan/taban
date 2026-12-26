import { test, expect } from '@playwright/test';

// G-87: "+ Yeni → Gider", kendi kategorisi, düzenleme, eski kasa çıkışına kategori, silme ve aylık kâr ekranı.
const RUN = Date.now().toString(36);
for (const width of [1280, 390]) {
  test(`gider ve aylık kâr ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    const acc = await (await page.request.post('/api/accounts', { data: { name: `Gider Kasası ${width} ${RUN}`, type: 'Kasa', currency: 'TRY', balance: 1000 } })).json();
    const balance = async () => (await (await page.request.get(`/api/accounts/${acc.id}/ekstre`)).json()).account.balance;
    const name = `Özel ${width} ${RUN}`;
    await page.goto('/dashboard');
    await page.getByTestId('quick-new').click();
    await page.getByTestId('quick-new-expense').click();
    await page.getByTestId('expense-category').selectOption('__own__');
    await page.getByTestId('expense-own').fill(name);
    await page.getByTestId('expense-amount').fill('1.234,50');
    await page.getByTestId('expense-account').selectOption(acc.id);
    await page.getByTestId('expense-save').click();
    const row = page.getByTestId('expense-row').filter({ hasText: name });
    await expect(row).toContainText('1.234,50 TRY');
    expect(await balance()).toBe(-234.5);
    await expect(page).toHaveURL(/\/giderler$/);

    await row.getByTestId('expense-edit').click();
    await expect(page.getByTestId('expense-category')).toHaveValue(name);
    await expect(page.getByTestId('expense-amount')).toHaveValue('1234,5');
    await page.getByTestId('expense-amount').fill('200');
    await page.getByTestId('expense-save').click();
    await expect(row).toContainText('200,00 TRY');
    expect(await balance()).toBe(800);

    // Eski kasa çıkışı: hesap sayfasından kategori
    await page.request.post('/api/payments', { data: { accountId: acc.id, amount: 50, method: 'Para Çıkışı', notes: 'eski', _type: 'PAID' } });
    await page.goto(`/accounts/${acc.id}`);
    await page.getByRole('row').filter({ hasText: 'eski' }).getByRole('button').click();
    await page.getByTestId('payment-expense').click();
    await page.getByTestId('expense-category').selectOption('Yakıt');
    await expect(page.getByTestId('expense-account')).toHaveValue(acc.id);
    await page.getByTestId('expense-save').click();
    await expect(page.getByText('Gider · Yakıt')).toBeVisible();
    expect(await balance()).toBe(750);

    await page.goto('/raporlar/kar');
    await expect(page.getByTestId('profit-net')).toBeVisible();
    await expect(page.getByTestId('profit-statement')).toContainText(name);
    expect(await page.evaluate('document.documentElement.scrollWidth <= innerWidth')).toBe(true);
    await expect(page.getByTestId('month-next')).toBeDisabled();
    await page.getByTestId('month-prev').click();
    await expect(page.getByTestId('profit-statement')).not.toContainText(name);

    await page.goto('/giderler');
    expect(await page.evaluate('document.documentElement.scrollWidth <= innerWidth')).toBe(true);
    await row.getByTestId('expense-delete').click();
    await page.getByTestId('expense-delete-ok').click();
    await expect(row).toHaveCount(0);
    expect(await balance()).toBe(950);
  });
}
