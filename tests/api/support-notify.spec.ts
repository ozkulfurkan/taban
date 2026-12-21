import { test, expect, APIRequestContext } from '@playwright/test';
import { readFileSync, existsSync } from 'fs';
import { prisma, RUN, PASSWORD, BASE_URL, createCompany, createUser, loggedIn, newClient, cleanup } from '../security/helpers';

// Yeni destek talebi bildirimi: adresler Destek Yönetimi'nden (yalnız ADMIN), ilk adres Kime, diğerleri CC.
// Gönderim NOTIFY_OUTBOX'tan okunur; adresler example.test alan adındadır (gerçek e-posta gitmez).
const OUTBOX = process.env.NOTIFY_OUTBOX;
test.skip(!OUTBOX, 'NOTIFY_OUTBOX tanımlı olmalı (sunucu ile aynı)');
test.describe.configure({ mode: 'serial' });

type Mail = { kind: string; to?: string | string[]; cc?: string | string[] | null; subject?: string; html?: string; replyTo?: string | null; attachments?: { filename: string; size: number }[] };
const all = (): Mail[] => (OUTBOX && existsSync(OUTBOX) ? readFileSync(OUTBOX, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l)) : []);
// Talep no firma başına sıfırdan başlar; eşleşme talep kimliğiyle (bağlantı) yapılır
const mailFor = (t: { id: string }) => all().filter(m => m.kind === 'mail' && m.html?.includes(`/destek-merkezi/talep/${t.id}"`));

let A: { companyId: string; owner: APIRequestContext; ownerEmail: string };
let admin: APIRequestContext;
let adminEmail: string;
let before: unknown = null;
const a1 = `destek-${RUN}@example.test`, a2 = `yonetici-${RUN}@example.test`, a3 = `teknik-${RUN}@example.test`;

test.beforeAll(async () => {
  before = (await prisma.platformSetting.findUnique({ where: { key: 'support.notifyEmails' } }))?.value ?? null;
  A = await createCompany('destek-bildirim');
  adminEmail = await createUser(A.companyId, `destek-admin-${RUN}`, 'EDITOR');
  await prisma.user.update({ where: { email: adminEmail }, data: { role: 'ADMIN' } });
  admin = await loggedIn(adminEmail);
});
test.afterAll(async () => {
  // Platform ayarını testten önceki haline getir
  if (before === null) await prisma.platformSetting.deleteMany({ where: { key: 'support.notifyEmails' } });
  else await prisma.platformSetting.update({ where: { key: 'support.notifyEmails' }, data: { value: before as any } });
  await cleanup();
});

async function openTicket(title: string, extra: Record<string, string> = {}, screenshot = false) {
  const multipart: Record<string, any> = { title, description: `Açıklama ${title}`, priority: 'KRITIK', module: 'Sipariş', type: 'BUG', ...extra };
  if (screenshot) multipart.screenshot = { name: 'ekran.png', mimeType: 'image/png', buffer: Buffer.from('\x89PNG\r\n\x1a\n' + 'x'.repeat(200), 'latin1') };
  const r = await A.owner.post('/api/support/tickets', { multipart });
  expect(r.status(), await r.text()).toBe(201);
  return (await r.json()) as { id: string; ticketNo: string };
}

test('ayar ucu yalnız platform yöneticisine açık; geçersiz adres reddedilir', async () => {
  const anon = await newClient();
  expect((await anon.get('/api/support/settings')).status()).toBe(401);
  expect((await anon.put('/api/support/settings', { data: { emails: a1 } })).status()).toBe(401);
  await anon.dispose();
  expect((await A.owner.get('/api/support/settings')).status()).toBe(403);
  expect((await A.owner.put('/api/support/settings', { data: { emails: a1 } })).status()).toBe(403);

  const bad = await admin.put('/api/support/settings', { data: { emails: `${a1}, adres-degil` } });
  expect(bad.status()).toBe(400);
  expect((await bad.json()).error).toContain('adres-degil');
  const many = Array.from({ length: 11 }, (_, i) => `k${i}-${RUN}@example.test`).join('\n');
  expect((await admin.put('/api/support/settings', { data: { emails: many } })).status()).toBe(400);
});

test('birden çok adres: ilki Kime, diğerleri CC; yanıt talebi açana gider', async () => {
  const r = await admin.put('/api/support/settings', { data: { emails: `${a1.toUpperCase()}\n${a2}, ${a3}; ${a2}` } });
  expect(r.status(), await r.text()).toBe(200);
  const s = await r.json();
  expect(s.emails).toEqual([a1, a2, a3]);
  expect((await (await admin.get('/api/support/settings')).json()).emails).toEqual([a1, a2, a3]);

  const t = await openTicket(`Bildirim testi ${RUN}`, {}, true);
  const [m] = mailFor(t);
  expect(m, 'outbox\'ta bildirim olmalı').toBeTruthy();
  expect(m.to).toBe(a1);
  expect(m.cc).toEqual([a2, a3]);
  expect(m.replyTo).toBe(A.ownerEmail);
  expect(m.subject).toBe(`[Destek] ${t.ticketNo} · Kritik · Bildirim testi ${RUN}`);
  expect(m.html).toContain(`destek-bildirim firma ${RUN}`);
  expect(m.html).toContain(`/destek-merkezi/talep/${t.id}`);
  expect(m.attachments?.[0]).toMatchObject({ filename: 'ekran.png' });
});

test('tek adreste CC yok; liste boşken e-posta gitmez ama talep açılır', async () => {
  await admin.put('/api/support/settings', { data: { emails: a2 } });
  const t1 = await openTicket(`Tek adres ${RUN}`, { priority: 'ORTA' });
  const [m] = mailFor(t1);
  expect(m.to).toBe(a2);
  expect(m.cc ?? null).toBeNull();
  expect(m.attachments).toBeUndefined();

  const off = await admin.put('/api/support/settings', { data: { emails: '' } });
  expect((await off.json()).emails).toEqual([]);
  const t2 = await openTicket(`Kapalı ${RUN}`);
  expect(mailFor(t2)).toHaveLength(0);
});

test('Destek Yönetimi sayfasında adresler yazılır, kaydedilir ve yenileyince durur', async ({ browser }) => {
  const ctx = await browser.newContext({ baseURL: BASE_URL, locale: 'tr-TR' });
  await ctx.addInitScript(() => localStorage.setItem('whats_new_v20260510', '1'));
  const page = await ctx.newPage();
  await page.goto('/login');
  await page.getByPlaceholder('ornek@firma.com').fill(adminEmail);
  await page.getByPlaceholder('••••••••').fill(PASSWORD);
  await page.getByRole('button', { name: /giriş|login/i }).click();
  await page.waitForURL(u => !u.pathname.startsWith('/login'), { timeout: 20000 });

  await page.goto('/admin/destek');
  const card = page.getByTestId('support-notify');
  await expect(card).toContainText('Bildirim kapalı');
  await expect(page.getByTestId('support-notify-emails')).toBeEnabled();
  await page.getByTestId('support-notify-emails').fill(`${a1}\n${a3}`);
  await page.getByTestId('support-notify-save').click();
  await expect(page.getByTestId('support-notify-saved')).toBeVisible();
  await expect(card).toContainText(`Kime: ${a1}`);
  await expect(card).toContainText(`CC: ${a3}`);

  await page.getByTestId('support-notify-emails').fill('yanlis');
  await page.getByTestId('support-notify-save').click();
  await expect(card.getByRole('alert')).toContainText('Geçersiz adres: yanlis');

  await page.reload();
  await expect(page.getByTestId('support-notify-emails')).toHaveValue(`${a1}\n${a3}`);
  await ctx.close();
});
