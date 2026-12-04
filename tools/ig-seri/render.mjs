// Instagram görselleri (seri 2): HTML şablon → JPEG (Playwright).
// Çalıştırma: node tools/ig-seri/render.mjs [slot,...]   Çıktı: public/ig/seri2/<slot>-{post,story}.jpg
// Ekran görüntüleri demo veritabanından alınmıştır (tools/ig-seri/shots); tüm firma ve kişi adları örnektir.
import { chromium } from 'playwright';
import { readFileSync, mkdirSync, writeFileSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import { SLOTS } from './series.mjs';

const D = dirname(fileURLToPath(import.meta.url));
const OUT = join(D, '../../public/ig/seri2');
const url = f => `file://${join(D, f)}`;
const pngSize = f => { const b = readFileSync(join(D, f)); return [b.readUInt32BE(16), b.readUInt32BE(20)]; };

const css = `
@font-face{font-family:Fraunces;font-weight:100 900;src:url(${url('fonts/fraunces-latin.woff2')}) format('woff2');unicode-range:u+00??,u+0131,u+0152-0153,u+02bb-02bc,u+02c6,u+02da,u+02dc,u+2000-206f,u+20ac,u+2122,u+2212}
@font-face{font-family:Fraunces;font-weight:100 900;src:url(${url('fonts/fraunces-latin-ext.woff2')}) format('woff2');unicode-range:u+0100-02ba,u+02bd-02c5,u+1e00-1e9f}
*{box-sizing:border-box;margin:0;padding:0}
body{font-family:'Inter',sans-serif;-webkit-font-smoothing:antialiased}
.f{position:relative;overflow:hidden;display:flex;flex-direction:column;padding:96px 84px 72px}
.dark{background:radial-gradient(120% 80% at 85% 0%,#8A2740 0%,#6B1A2C 45%,#3F0D19 100%);color:#fff}
.light{background:linear-gradient(180deg,#F8F6F2 0%,#F1EDE7 100%);color:#1E1A17}
.kick{display:flex;align-items:center;gap:20px;font-size:28px;letter-spacing:.24em;font-weight:700;text-transform:uppercase}
.kick:before{content:'';width:48px;height:3px;background:currentColor}
.dark .kick{color:#EBC9CF}.light .kick{color:#6B1A2C}
h1{font-family:Fraunces,serif;font-weight:600;font-variation-settings:'opsz' 48,'SOFT' 0;letter-spacing:-.01em;line-height:1.04;margin-top:34px}
.sub{font-size:36px;line-height:1.35;margin-top:30px}
.dark .sub{color:#EBD7D9}.light .sub{color:#4A403A}
.stage{flex:1;display:flex;align-items:center;justify-content:center;min-height:0;margin-top:44px}
.card{border-radius:26px;overflow:hidden;background-repeat:no-repeat;box-shadow:0 30px 80px rgba(0,0,0,.35),0 0 0 1px rgba(0,0,0,.06)}
.light .card{box-shadow:0 24px 60px rgba(60,30,20,.18),0 0 0 1px rgba(0,0,0,.06)}
.paper{border-radius:6px}
.phone{border-radius:78px;background:#111;padding:20px;box-shadow:0 40px 90px rgba(0,0,0,.45),0 0 0 3px #2a2a2a inset}
.phone img{display:block;width:100%;border-radius:60px}
.foot{display:flex;align-items:center;justify-content:space-between;margin-top:56px}
.brand{display:flex;align-items:center;gap:20px;font-size:38px;font-weight:800;letter-spacing:.12em}
.brand img{width:64px;height:64px;border-radius:16px}
.site{font-size:34px;font-weight:600}
.dark .site{color:#EBC9CF}.light .site{color:#6B1A2C}
.pill{margin-top:56px;margin-bottom:170px;border-radius:999px;text-align:center;font-size:40px;font-weight:700;padding:30px}
.dark .pill{background:#EACBD1;color:#6B1A2C}.light .pill{background:#6B1A2C;color:#fff}
.li{display:flex;gap:24px;align-items:center;font-size:38px;padding:24px 0;border-bottom:2px solid rgba(255,255,255,.14)}
.li i{flex:none;width:52px;height:52px;border-radius:50%;background:#EACBD1;color:#6B1A2C;display:grid;place-items:center;font-style:normal;font-weight:800;font-size:28px}
`;

// Kırpılmış ekran: kaynak pikselleri {src,x,y,w,h}; sahneye sığacak ölçek tarayıcıda hesaplanır
const shot = s => {
  const [W, H] = pngSize(`shots/${s.src}`);
  const c = { x: 0, y: 0, w: W, h: H, ...s };
  return `<div class="card ${s.paper ? 'paper' : ''}" data-crop='${JSON.stringify({ ...c, W, H })}' style="background-image:url(${url(`shots/${s.src}`)})"></div>`;
};
const phone = (src, w) => `<div class="phone" data-fitphone style="width:${w}px"><img src="${url(`shots/${src}`)}"></div>`;
const fit = `<script>
for (const el of document.querySelectorAll('[data-crop]')) {
  const c = JSON.parse(el.dataset.crop), st = el.parentElement.getBoundingClientRect();
  const k = Math.min(st.width / c.w, st.height / c.h);
  el.style.width = c.w * k + 'px'; el.style.height = c.h * k + 'px';
  el.style.backgroundSize = c.W * k + 'px ' + c.H * k + 'px';
  el.style.backgroundPosition = -c.x * k + 'px ' + -c.y * k + 'px';
}
for (const el of document.querySelectorAll('[data-fitphone]')) {
  const st = el.closest('.stage').getBoundingClientRect(), max = (st.height - 40) * 1170 / 2532 + 40;
  if (el.getBoundingClientRect().width > max) el.style.width = max + 'px';
}
document.body.dataset.ready = '1';
</script>`;

const page = (w, h, theme, body) => `<!doctype html><html lang="tr"><head><meta charset="utf-8"><style>${css}</style></head>
<body><div class="f ${theme}" style="width:${w}px;height:${h}px">${body}</div>${fit}</body></html>`;

function head(s, size) {
  const t = s[size];
  return `<div class="kick">${s.kicker}</div><h1 style="font-size:${t.hs ?? (size === 'post' ? 84 : 100)}px">${t.title}</h1>${t.sub ? `<div class="sub">${t.sub}</div>` : ''}`;
}
const visual = (s, size) => {
  const v = s[size].visual ?? s.post.visual;
  if (v.phone) return `<div style="display:flex;gap:56px;align-items:center;height:100%">${v.list ? `<div style="flex:1">${v.list.map(x => `<div class="li"><i>✓</i><span>${x}</span></div>`).join('')}</div>` : ''}${phone(v.phone, v.w ?? 380)}</div>`;
  return shot(v);
};
const post = s => page(1080, 1350, s.theme, `${head(s, 'post')}<div class="stage">${visual(s, 'post')}</div>
  <div class="foot"><div class="brand"><img src="${url('shots/icon.png')}">SOLECOST</div><div class="site">solecost.com</div></div>`);
const story = s => page(1080, 1920, s.theme, `<div style="height:150px"></div>${head(s, 'story')}<div class="stage">${visual(s, 'story')}</div>
  <div class="pill">solecost.com · 1 yıl ücretsiz</div>`);

const only = process.argv[2]?.split(',');
mkdirSync(OUT, { recursive: true });
const b = await chromium.launch({ executablePath: process.env.PW_CHROMIUM_PATH || '/opt/pw-browsers/chromium' });
for (const s of SLOTS.filter(x => x.post && (!only || only.includes(x.slot)))) {
  for (const [kind, html, w, h] of [['post', post(s), 1080, 1350], ['story', story(s), 1080, 1920]]) {
    const p = await b.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
    const tmp = join(D, `.tmp-${s.slot}-${kind}.html`);
    writeFileSync(tmp, html);
    await p.goto(`file://${tmp}`, { waitUntil: 'load' });
    await p.waitForSelector('body[data-ready]');
    await p.evaluate('document.fonts.ready');
    await p.waitForTimeout(300);
    await p.screenshot({ path: join(OUT, `${s.slot}-${kind}.jpg`), type: 'jpeg', quality: 90 });
    await p.close();
    (await import('fs')).unlinkSync(tmp);
    console.log(`${s.slot}-${kind}.jpg`);
  }
}
await b.close();
