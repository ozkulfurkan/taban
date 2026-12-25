import { test, expect } from '@playwright/test';

// Safari'nin eski sürümleri SVG simge göstermez; .ico ve Apple simgesi oturumsuz da açılmalı.
test('sekme simgesi: ico, svg ve Apple simgesi sayfada bağlı ve açılıyor', async ({ request }) => {
  const html = await (await request.get('/login')).text();
  for (const [url, type] of [['/favicon.ico', /image\/(x-icon|vnd)/], ['/favicon.svg', /image\/svg/], ['/apple-touch-icon.png', /image\/png/]] as const) {
    expect(html).toContain(`href="${url}"`);
    const r = await request.get(url);
    expect(r.status(), url).toBe(200);
    expect(r.headers()['content-type'], url).toMatch(type);
  }
});
