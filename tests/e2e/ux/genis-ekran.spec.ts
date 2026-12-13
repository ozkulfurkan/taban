import { test, expect, Browser } from '@playwright/test';

// Masaüstünde çalışma alanı ekranı doldurur: geniş ekranda iki yanda büyük boşluk kalmaz,
// çok geniş ekranda ise satırlar sonsuza uzamaz (1920px sınır). Hiçbir genişlikte yatay kaydırma olmaz.

const PAGES = ['/orders', '/customers', '/materials', '/dashboard'];

/** Sayfa içeriğinin (kabuk içindeki ilk öğe) genişliği ve yatay kaydırma */
const measure = `(() => { const main = document.querySelector('main'); const pg = main?.children[1]?.firstElementChild;
  const r = pg?.getBoundingClientRect(); return { width: Math.round(r?.width || 0), area: Math.round(main?.getBoundingClientRect().width || 0),
  hscroll: document.documentElement.scrollWidth > innerWidth || (!!main && main.scrollWidth > main.clientWidth) }; })()`;

async function open(browser: Browser, width: number) {
  const ctx = await browser.newContext({ viewport: { width, height: 1000 }, storageState: 'tests/.auth/user.json' });
  await ctx.addInitScript(() => { try { localStorage.setItem('whats_new_v20260510', '1'); } catch {} });
  return { ctx, page: await ctx.newPage() };
}

test('1920px: içerik alanı doldurur', async ({ browser }) => {
  const { ctx, page } = await open(browser, 1920);
  for (const url of PAGES) {
    await page.goto(url);
    await expect(page.locator('main h1, main h2').first()).toBeVisible();
    const m = await page.evaluate(measure) as { width: number; area: number; hscroll: boolean };
    expect(m.width, url).toBeGreaterThan(1400);
    expect(m.width / m.area, url).toBeGreaterThan(0.9);
    expect(m.hscroll, url).toBe(false);
  }
  await ctx.close();
});

test('2560px: içerik 1920px ile sınırlı, ortalı', async ({ browser }) => {
  const { ctx, page } = await open(browser, 2560);
  await page.goto('/orders');
  await expect(page.locator('main h1, main h2').first()).toBeVisible();
  const m = await page.evaluate(measure) as { width: number; hscroll: boolean };
  expect(m.width).toBeLessThanOrEqual(1920);
  expect(m.width).toBeGreaterThan(1700);
  expect(m.hscroll).toBe(false);
  await ctx.close();
});

test('1366px: dizüstünde yatay kaydırma yok', async ({ browser }) => {
  const { ctx, page } = await open(browser, 1366);
  for (const url of PAGES) {
    await page.goto(url);
    await expect(page.locator('main h1, main h2').first()).toBeVisible();
    expect((await page.evaluate(measure) as { hscroll: boolean }).hscroll, url).toBe(false);
  }
  await ctx.close();
});
