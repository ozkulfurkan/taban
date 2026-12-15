// Instagram görselleri: instagram.html içindeki her slaytı 3 biçimde PNG olarak çıkarır.
// Çıktı: out/instagram/{4x5,1x1,story}/NN-ad.png
// Kullanım: node tools/promo-video/instagram.mjs [biçim,virgüllü] [slayt-no,virgüllü]
import { chromium } from 'playwright';
import { mkdirSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath, pathToFileURL } from 'url';

const DIR = dirname(fileURLToPath(import.meta.url));
const SIZES = { '4x5': [1080, 1350], '1x1': [1080, 1080], story: [1080, 1920] };
const fmts = process.argv[2]?.split(',') ?? Object.keys(SIZES);
const only = process.argv[3]?.split(',').map(Number);

const browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM_PATH || undefined });
try {
  for (const fmt of fmts) {
    const [w, h] = SIZES[fmt];
    const out = join(DIR, 'out', 'instagram', fmt);
    mkdirSync(out, { recursive: true });
    const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
    const url = (i) => `${pathToFileURL(join(DIR, 'instagram.html')).href}?fmt=${fmt}&slide=${i}`;
    await page.goto(url(0));
    const count = await page.evaluate('window.SLIDE_COUNT');
    for (let i = 0; i < count; i++) {
      if (only && !only.includes(i + 1)) continue;
      await page.goto(url(i));
      await page.waitForFunction('window.READY === true');
      await page.evaluate('document.fonts.ready');
      await page.waitForFunction('Array.from(document.images).every(i => i.complete && i.naturalWidth > 0)');
      await page.waitForTimeout(200);
      const id = await page.evaluate('window.SLIDE_ID');
      const file = join(out, `${String(i + 1).padStart(2, '0')}-${id}.png`);
      await page.screenshot({ path: file });
      console.log(fmt, file.replace(DIR + '/', ''));
    }
    await page.close();
  }
} finally {
  await browser.close();
}
