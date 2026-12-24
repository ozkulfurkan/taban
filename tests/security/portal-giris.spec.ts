import { test, expect, request } from '@playwright/test';

const BASE = process.env.BASE_URL || 'http://localhost:3000';

test('oturumsuz portal ziyaretçisi kendi giriş sayfasına, firma ziyaretçisi firma girişine gider', async () => {
  const ctx = await request.newContext({ baseURL: BASE });
  const to = async (p: string) => {
    const r = await ctx.get(p, { maxRedirects: 0 });
    expect(r.status(), p).toBe(307);
    return new URL(r.headers()['location'], BASE).pathname;
  };
  for (const p of ['/portal/orders', '/portal/orders/abc', '/portal/dashboard', '/portal/catalog', '/portal/hesap']) expect(await to(p)).toBe('/portal/login');
  for (const p of ['/portal/fason/orders', '/portal/fason/dashboard']) expect(await to(p)).toBe('/portal/fason/login');
  for (const p of ['/dashboard', '/invoices', '/portal-admin']) expect(await to(p)).toBe('/login');
  expect((await ctx.get('/portal/fason/login', { maxRedirects: 0 })).status()).toBe(200);
  expect((await ctx.get('/portal/login', { maxRedirects: 0 })).status()).toBe(200);
});
