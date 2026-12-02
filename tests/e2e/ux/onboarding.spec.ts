import { test, expect } from '@playwright/test';

// B-1: ana sayfada "Başlarken" adımları; tamamlanan adım işaretli, hepsi bitince kart görünmez.
test('başlarken kartı adım durumlarını gösterir ve gizlenebilir', async ({ page }) => {
  await page.addInitScript("localStorage.removeItem('onboarding_hidden')");
  await page.route('**/api/onboarding', r => r.fulfill({ json: { steps: { company: true, customer: true, material: false, product: false, invoice: false } } }));
  await page.goto('/dashboard');
  const card = page.getByTestId('onboarding');
  await expect(card).toContainText('2/5 adım tamamlandı');
  await expect(page.getByTestId('onboarding-company')).toHaveAttribute('data-done', '1');
  await expect(page.getByTestId('onboarding-material')).toHaveAttribute('data-done', '0');
  await card.getByRole('button', { name: 'Gizle' }).click();
  await expect(card).toHaveCount(0);
});

test('tüm adımlar tamamsa kart görünmez', async ({ page }) => {
  await page.addInitScript("localStorage.removeItem('onboarding_hidden')");
  await page.route('**/api/onboarding', r => r.fulfill({ json: { steps: { company: true, customer: true, material: true, product: true, invoice: true } } }));
  await page.goto('/dashboard');
  await expect(page.getByText('Finansal Özet')).toBeVisible();
  await expect(page.getByTestId('onboarding')).toHaveCount(0);
});
