// Kayıt olma: web'de kayıt, doğrulama e-postası (Spam klasörü), web ve mobilden giriş.
// Ön koşul: demo web (:3001) NOTIFY_OUTBOX ile çalışmalı (doğrulama e-postası gerçekten gönderilmez, dosyaya yazılır);
// mobil web çıktısı :8090. E-posta ekranı temsilidir; içindeki mesaj uygulamanın gönderdiği gerçek e-postadır.
import { readFileSync, existsSync } from 'fs';
import { sql, WEB } from '../lib.mjs';

const APP = process.env.MOBILE ?? 'http://localhost:8090';
const OUTBOX = process.env.NOTIFY_OUTBOX ?? '/tmp/egitim-outbox.jsonl';
const EMAIL = 'kayit-ornek@solecost.demo';
const PASSWORD = 'Taban2026';
const BRAND = '#6B1A2C';

/** Kayıt sırasında gönderilen son doğrulama e-postası (test kutusundan) */
function lastVerifyMail() {
  if (!existsSync(OUTBOX)) return null;
  const lines = readFileSync(OUTBOX, 'utf8').trim().split('\n').reverse();
  for (const l of lines) {
    try { const m = JSON.parse(l); if (m.kind === 'mail' && String(m.to).includes(EMAIL)) return m; } catch {}
  }
  return null;
}

// Temsili e-posta kutusu (markasız): klasörler solda, mesaj sağda
const mailbox = (subject, html, spam) => `<!doctype html><html lang="tr"><head><meta charset="utf-8"><style>
  html,body{margin:0;height:100%;font-family:Inter,'Helvetica Neue',Arial,sans-serif;background:#F3EFEA;color:#231E19}
  .top{height:56px;background:#fff;border-bottom:1px solid #E7E1D9;display:flex;align-items:center;padding:0 24px;gap:12px;font-weight:700}
  .top i{width:30px;height:30px;border-radius:8px;background:#A89E92;display:inline-block}
  .wrap{display:flex;height:calc(100% - 57px)}
  .side{width:230px;background:#FAF8F5;border-right:1px solid #E7E1D9;padding:16px 10px;box-sizing:border-box}
  .f{padding:10px 14px;border-radius:10px;margin-bottom:4px;font-size:15px;display:flex;justify-content:space-between}
  .f.on{background:#F5E4E7;color:${BRAND};font-weight:700}
  .list{width:360px;border-right:1px solid #E7E1D9;background:#fff}
  .row{padding:14px 18px;border-bottom:1px solid #F3EFEA;font-size:14px}
  .row b{display:block;font-size:15px;margin-bottom:3px}
  .row.sel{background:#FBF4F5;border-left:4px solid ${BRAND}}
  .msg{flex:1;background:#fff;padding:26px 34px;overflow:auto;font-size:15px;line-height:1.55}
  .msg h2{margin:0 0 6px;font-size:22px}
  .from{color:#776D62;font-size:13px;margin-bottom:22px}
  .empty{color:#A89E92;padding:40px 18px;font-size:14px}
</style></head><body>
<div class="top"><i></i> E-posta kutunuz</div>
<div class="wrap">
  <div class="side">
    <div class="f ${spam ? '' : 'on'}" id="inbox">Gelen kutusu <span>${spam ? '' : '1'}</span></div>
    <div class="f" >Gönderilenler</div>
    <div class="f ${spam ? 'on' : ''}" id="spam">Gereksiz / Spam <span>${spam ? '1' : ''}</span></div>
  </div>
  <div class="list">${spam === 'empty-inbox'
    ? '<div class="empty">Gelen kutusunda yeni e-posta yok</div>'
    : `<div class="row sel" id="mail"><b>SoleCost</b>${subject}</div>`}</div>
  <div class="msg">${spam === 'empty-inbox' ? '' : `<h2>${subject}</h2><div class="from">SoleCost &lt;bildirim@solecost.com&gt; · kime: ${EMAIL}</div>${html}`}</div>
</div></body></html>`;

export default {
  slug: 'kayit',
  kicker: 'Başlangıç',
  title: 'SoleCost’a Nasıl Kayıt Olunur?',
  summary: ['Web sitesinden ücretsiz kayıt', 'E-postanızı doğrulayın (Spam klasörüne de bakın)', 'Web’den giriş', 'iPhone uygulamasından aynı hesapla giriş'],
  as: 'none',
  mobile: true,
  async prepare() {
    // Önceki kayıttan kalan örnek hesap ve firması silinir (video her seferinde aynı çıksın)
    const cid = sql(`SELECT "companyId" FROM "User" WHERE email = '${EMAIL}'`);
    if (!cid) return;
    // Firmaya bağlı tüm tablolar (kayıtta açılan varsayılan kasa vb.); yabancı anahtar sırası için birkaç tur
    const tables = sql(`SELECT table_name FROM information_schema.columns WHERE column_name = 'companyId' AND table_schema = 'public'`).split('\n').filter(t => t && t !== 'User');
    for (let round = 0; round < 4; round++) {
      for (const t of tables) { try { sql(`DELETE FROM "${t}" WHERE "companyId" = '${cid}'`); } catch {} }
    }
    sql(`DELETE FROM "User" WHERE "companyId" = '${cid}'`);
    sql(`DELETE FROM "Company" WHERE id = '${cid}'`);
  },
  async run(h) {
    const { p } = h;
    // Kayıt ortamı TCMB'ye bağlanamaz: ekranda "kur alınamadı" uyarısı yerine güncel kur görünsün
    for (const u of ['**/api/tcmb-rates', '**/api/exchange-rates']) {
      await p.context().route(u, r => r.fulfill({ json: { usd: 42.35, eur: 49.12, date: '11/28/2026' } }));
    }
    // 1) Web'de kayıt
    await h.go('/', 1800);
    await h.say('Kayıt web sitesinden yapılır: solecost.com adresine girin ve "Ücretsiz başla"ya tıklayın.', 1200);
    await h.click(p.getByRole('link', { name: 'Ücretsiz başla' }).first(), 2200);
    await h.say('Adınızı, firma adınızı, e-posta adresinizi ve bir şifre girin.', 600);
    await h.type(p.locator('#reg-name'), 'Ahmet Usta', 60);
    await h.type(p.locator('#reg-company'), 'Örnek Taban Ltd.', 50);
    await h.type(p.locator('#reg-email'), EMAIL, 40);
    await h.type(p.locator('#reg-password'), PASSWORD, 80);
    await h.say('Şifre en az 8 karakter olmalı; harf ve rakam içermeli.', 2400);
    await h.click(p.locator('button[type=submit]').first(), 300);
    await p.getByText('Hesabınız Oluşturuldu').waitFor({ timeout: 15000 });
    await h.say('Hesabınız oluşturuldu. E-posta adresinize bir doğrulama bağlantısı gönderildi.', 2400);
    await p.waitForURL(/\/login/, { timeout: 15000 }).catch(() => {});
    await h.wait(800);
    sql(`UPDATE "Company" SET "usdToTry" = 42.35, "eurToTry" = 49.12 WHERE id = (SELECT "companyId" FROM "User" WHERE email = '${EMAIL}')`);

    // 2) E-postayı doğrulayın
    const mail = lastVerifyMail();
    if (!mail) throw new Error(`Doğrulama e-postası bulunamadı (${OUTBOX}). Web sunucusunu NOTIFY_OUTBOX ile başlatın.`);
    // Bağlantı demo sunucusuna göre üretildi; ekranda canlı adres görünsün
    const html = String(mail.html).replace(/style="background:#6B1A2C/, 'id="verify" style="background:#6B1A2C')
      .split(WEB).join('https://www.solecost.com');
    await h.hide();
    await p.setContent(mailbox(mail.subject, html, 'empty-inbox'));
    await h.wait(400); await p.evaluate(h.overlay);
    await h.say('E-posta kutunuzu açın. Doğrulama e-postası birkaç dakika içinde gelir.', 2600);
    await h.point(p.locator('#spam'), 600);
    await h.say('Gelen kutusunda yoksa "Gereksiz / Spam" klasörüne bakın.', 1400);
    await p.setContent(mailbox(mail.subject, html, true)); await p.evaluate(h.overlay);
    await h.point(p.locator('#mail'), 800);
    await h.say('E-posta orada ise "Spam değil" olarak işaretleyin; sonraki bildirimler gelen kutunuza düşer.', 3200);
    await h.say('Hiç gelmediyse giriş sayfasında giriş yapmayı deneyin: SoleCost doğrulama e-postasını yeniden gönderir.', 3400);
    await h.point(p.locator('#verify'), 800);
    await h.say('E-postadaki "E-postamı Doğrula" düğmesine tıklayın.', 1600);
    await h.moveTo(p.locator('#verify'));
    const href = await p.locator('#verify').getAttribute('href');
    await p.mouse.down(); await h.wait(80); await p.mouse.up();
    // E-postadaki bağlantı canlı adrese göre üretilir; kayıt demo sunucusunda açılır
    await p.goto(href.replace(/^https?:\/\/[^/]+/, WEB));
    await p.waitForURL(/\/login/, { timeout: 15000 });
    await h.wait(1200);
    await h.say('Adresiniz doğrulandı. Artık giriş yapabilirsiniz.', 2600);

    // 3) Web'den giriş
    await h.type(p.locator('input[type=email]'), EMAIL, 30);
    await h.type(p.locator('input[type=password]'), PASSWORD, 60);
    await h.click(p.locator('button[type=submit]').first(), 300);
    await p.waitForURL(/\/dashboard/, { timeout: 30000 });
    await h.wait(1800);
    await h.say('Web’den giriş yaptınız: firmanızın ana sayfası açıldı. Ürün, müşteri ve tedarikçilerinizi eklemeye başlayabilirsiniz.', 3800);

    // 4) Mobil: aynı hesapla giriş
    const f = await h.phone(`${APP}/login`);
    await h.say('iPhone’da App Store’dan "SoleCost" uygulamasını indirin. Uygulamada yeni kayıt yoktur; web’de açtığınız hesapla girersiniz.', 3800);
    await h.type(f.getByTestId('login-email'), EMAIL, 35);
    await h.type(f.getByTestId('login-password'), PASSWORD, 60);
    await h.say('Aynı e-posta ve şifreyle "Firma girişi" yapın.', 800);
    await h.click(f.getByTestId('login-submit'), 3200);
    await f.getByTestId('home-customers').waitFor({ timeout: 20000 });
    await h.say('Hepsi bu kadar: web ve telefon aynı hesabı ve aynı verileri kullanır.', 3600);
  },
  recap: [
    'solecost.com → Ücretsiz başla → bilgilerinizi girin',
    'E-postadaki "E-postamı Doğrula"ya tıklayın (gelmediyse Spam klasörü)',
    'Web’den ve iPhone uygulamasından aynı e-posta ve şifreyle giriş',
  ],
};
