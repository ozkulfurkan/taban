import { test, expect } from '@playwright/test';

// B-10: telefonda (375 px) listeler kart olarak; tablo gizli, sayfa yana taşmaz.
test.use({ viewport: { width: 375, height: 812 } });

for (const path of ['/invoices', '/purchases', '/products', '/raporlar/satis-alis?preset=year']) {
  test(`telefon: ${path} kart görünümü`, async ({ page }) => {
    await page.goto(path);
    const cards = page.getByTestId('mobile-cards');
    // Liste boşsa kart alanı da çıkmayabilir; varsa görünür ve tablo gizli olmalı
    if (await cards.count()) {
      await expect(cards).toBeVisible();
      await expect(page.locator('table').first()).toBeHidden();
    }
    const overflow = await page.evaluate('document.documentElement.scrollWidth - window.innerWidth');
    expect(overflow).toBeLessThanOrEqual(1);
  });
}
