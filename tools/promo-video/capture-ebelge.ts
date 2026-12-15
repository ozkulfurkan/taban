// Instagram görselleri için e-belge ekranları (e-Fatura, e-İrsaliye, gelen faturalar, entegratör ayarı).
// Ön koşul: demo veritabanıyla web 3001'de, SAHTE entegratörle (EINVOICE_MOCK=1) çalışıyor olmalı; dışarıya belge gitmez.
// Demo firmaya sahte vergi bilgisi ve e-Fatura ayarı yazılır, örnek satıştan sahte e-İrsaliye ve e-Fatura kesilir.
// Bu yüzden önce demo veritabanının yedeğini alın, iş bitince geri yükleyin:
//   pg_dump -Fc taban_demo > demo.dump  …  pg_restore --clean -d taban_demo demo.dump
// Kullanım: DATABASE_URL=<demo veritabanı> npx tsx tools/promo-video/capture-ebelge.ts
import { chromium, type Page } from 'playwright';
import { PrismaClient } from '@prisma/client';
import { mkdirSync } from 'fs';
import { join } from 'path';

const OUT = join(__dirname, 'shots');
const WEB = process.env.WEB ?? 'http://localhost:3001';
const STAFF = { email: 'test@solecost.com', password: 'Test123456' };
const SALE_NO = process.env.SALE_NO ?? 'FTR-2026-0061';
const prisma = new PrismaClient();
const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
mkdirSync(OUT, { recursive: true });

async function main() {
  const user = await prisma.user.findFirstOrThrow({ where: { email: STAFF.email } });
  const companyId = user.companyId!;
  const sale = await prisma.invoice.findFirstOrThrow({ where: { companyId, invoiceNo: SALE_NO }, include: { customer: true } });
  const company = await prisma.company.findUniqueOrThrow({ where: { id: companyId } });
  const keep = {
    company: { taxId: company.taxId, taxOffice: company.taxOffice, city: company.city, district: company.district, address: company.address },
    customer: { taxId: sale.customer.taxId, taxOffice: sale.customer.taxOffice, city: sale.customer.city, district: sale.customer.district, postalCode: sale.customer.postalCode, address: sale.customer.address },
  };
  // Sahte vergi bilgileri (sahte entegratörde son hanesi çift VKN e-Fatura mükellefi sayılır)
  await prisma.company.update({ where: { id: companyId }, data: { taxId: '1234567890', taxOffice: 'Merter', city: 'İstanbul', district: 'Güngören', address: company.address || 'Deneme Sk. No:1' } });
  await prisma.customer.update({ where: { id: sale.customerId }, data: { taxId: '5544332210', taxOffice: 'Bayrampaşa', city: 'İstanbul', district: 'Bayrampaşa', postalCode: '34030', address: sale.customer.address || 'Örnek Cd. No:5' } });

  let cekDates: { id: string; vadesi: Date }[] = [];
  const browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM_PATH || '/opt/pw-browsers/chromium', args: ['--lang=tr-TR'], env: { ...process.env, LANG: 'tr_TR.UTF-8', LANGUAGE: 'tr_TR' } });
  try {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, baseURL: WEB, locale: 'tr-TR' });
    await ctx.addInitScript(() => { try { localStorage.setItem('whats_new_v20260510', '1'); } catch { /* */ } });
    const p = await ctx.newPage();
    await p.goto('/login');
    await p.fill('input[type=email]', STAFF.email); await p.fill('input[type=password]', STAFF.password);
    await p.click('button[type=submit]'); await p.waitForURL('**/dashboard', { timeout: 30000 });

    // Sahte entegratör ayarı (şifre ve kod uydurma; EINVOICE_MOCK=1 ile hiçbir yere gönderilmez)
    const s = await p.request.put('/api/settings/einvoice', { data: { integrator: { provider: 'n11faturam', password: 'demo-sifre', corporateCode: 'DEMO01', testMode: false }, company: { taxOffice: 'Merter', city: 'İstanbul', district: 'Güngören', postalCode: '34165' } } });
    if (!s.ok()) throw new Error(`ayar: ${s.status()} ${await s.text()}`);

    const shot = async (name: string, pg: Page = p, clip?: { selector: string; pad?: number }) => {
      await wait(600);
      if (clip) {
        const box = await pg.locator(clip.selector).first().boundingBox();
        if (!box) throw new Error(`${name}: ${clip.selector} yok`);
        const pad = clip.pad ?? 24;
        await pg.screenshot({ path: join(OUT, `${name}.png`), clip: { x: Math.max(0, box.x - pad), y: Math.max(0, box.y - pad), width: box.width + pad * 2, height: box.height + pad * 2 } });
      } else await pg.screenshot({ path: join(OUT, `${name}.png`) });
      console.log('ok', name);
    };

    // 1) Satış detayı + e-Belge menüsü
    await p.goto(`/invoices/${sale.id}`); await p.waitForLoadState('networkidle');
    await p.getByTestId('ebelge-menu').click();
    await shot('b-satis-menu');

    // 2) e-İrsaliye penceresi (taşıyıcı / şoför / araç)
    await p.getByTestId('ebelge-edespatch').click();
    await p.getByTestId('edespatch-modal').waitFor();
    await p.getByTestId('ed-plate').fill('34 SLC 2026').catch(() => {});
    await p.getByTestId('ed-driver').fill('Deneme Şoför').catch(() => {});
    await p.getByTestId('ed-tckn').fill('10000000146').catch(() => {});
    await shot('b-eirsaliye-modal');
    await shot('b-eirsaliye-modal-yakin', p, { selector: '[data-testid=edespatch-modal]' });
    await p.getByTestId('ed-send').click();
    await p.getByTestId('ed-result').waitFor({ timeout: 20000 }).catch(() => {});
    await shot('b-eirsaliye-sonuc', p, { selector: '[data-testid=edespatch-modal]' });
    await p.getByTestId('ed-close').click().catch(() => p.keyboard.press('Escape'));
    await p.reload(); await p.waitForLoadState('networkidle');

    // 3) e-Fatura penceresi (senaryo, tip) ve gönderim sonucu
    await p.getByTestId('ebelge-menu').click();
    await p.getByTestId('ebelge-efatura').click();
    await p.getByTestId('einvoice-modal').waitFor();
    await shot('b-efatura-modal');
    await shot('b-efatura-modal-yakin', p, { selector: '[data-testid=einvoice-modal]' });
    await p.getByTestId('einvoice-confirm-yes').first().click();
    const ticari = p.getByTestId('einvoice-send-ticari');
    if (await ticari.isVisible({ timeout: 3000 }).catch(() => false)) {
      await shot('b-efatura-senaryo', p);
      await ticari.click();
    }
    await p.getByTestId('ei-result').waitFor({ timeout: 20000 }).catch(() => {});
    await shot('b-efatura-sonuc', p, { selector: '[data-testid=einvoice-modal]' });
    await p.getByTestId('ei-close').click().catch(() => p.keyboard.press('Escape'));
    await p.reload(); await p.waitForLoadState('networkidle');
    await p.getByTestId('einvoice-refresh').first().click().catch(() => {});
    await wait(1500);
    await shot('b-satis-kart');

    // 4) Gelen faturalar
    await p.goto('/purchases/incoming'); await p.waitForLoadState('networkidle');
    await p.getByTestId('incoming-sync').click().catch(() => {});
    await p.getByTestId('incoming-row').first().waitFor({ timeout: 20000 });
    await wait(1000);
    await shot('b-gelen');

    // 5) Entegratör ayarı
    await p.goto('/settings/efatura'); await p.waitForLoadState('networkidle');
    await p.getByText(/Entegratör Bilgileri/i).first().click().catch(() => {});
    await shot('b-entegrator');

    // 6) Genel tanıtım için güncel web ekranları (i-*)
    const page = async (name: string, url: string, prep?: (pg: Page) => Promise<void>) => {
      await p.goto(url); await p.waitForLoadState('networkidle'); await wait(1200);
      if (prep) await prep(p);
      await shot(name);
    };
    await page('i-dashboard', '/dashboard');
    await page('i-urun-maliyet', '/products/prod-4', async pg => {
      const b = pg.getByRole('button', { name: /Maliyet Hesapla/ });
      if (await b.count()) { await b.first().click(); await wait(1200); }
    });
    await page('i-siparisler', '/orders');
    await page('i-cari', '/customers/cust-1');
    // Portföydeki çekler 4–5 ay vadeli görünsün (vadesi geçmiş çek göstermeyelim); finally'de eski tarihler geri yazılır
    const ceks = await prisma.cek.findMany({ where: { companyId, durum: 'PORTFOY' }, orderBy: { vadesi: 'asc' }, select: { id: true, vadesi: true } });
    cekDates = ceks;
    for (let i = 0; i < ceks.length; i++) await prisma.cek.update({ where: { id: ceks[i].id }, data: { vadesi: new Date(Date.now() + (122 + i * 2) * 86400000) } });
    await page('i-cekler', '/cek-portfolyo');
    await page('i-hammadde', '/materials');
    await page('i-sevkiyat', '/sevkiyat');
  } finally {
    await browser.close();
    // Vergi bilgileri eski hâline döner; kesilen sahte belgeler için demo yedeği geri yüklenir (dosya başındaki not)
    await prisma.company.update({ where: { id: companyId }, data: keep.company });
    await prisma.customer.update({ where: { id: sale.customerId }, data: keep.customer });
    for (const c of cekDates) await prisma.cek.update({ where: { id: c.id }, data: { vadesi: c.vadesi } });
    await prisma.$disconnect();
  }
}
main().catch(e => { console.error(e); process.exit(1); });
