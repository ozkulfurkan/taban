import { test, expect } from '@playwright/test';
import { prisma, RUN, PASSWORD, createCompany, loggedIn, newClient, cleanup } from './helpers';

// Test raporu (12/2026) PR-1: e-posta harf büyüklüğü (H-2), şifremi unuttum nötr yanıt (H-5),
// maliyet hesaplamada hammadde para birimi çevirisi (H-1), yeni hesap TL ile başlar (H-4).
test.afterAll(async () => { await prisma.user.deleteMany({ where: { email: { contains: `rf-${RUN}`, mode: 'insensitive' } } }).catch(() => {}); await cleanup(); });

test('e-posta: büyük harfle kayıt küçük harfle saklanır; farklı harf büyüklüğüyle ikinci kayıt reddedilir; büyük harfle giriş olur', async () => {
  const api = await newClient();
  const upper = `RF-${RUN}@Example.TEST`;
  const r1 = await api.post('/api/signup', { data: { email: upper, password: PASSWORD, name: 'Rapor', companyName: `RF ${RUN}` } });
  expect(r1.status(), await r1.text()).toBe(201);
  const u = await prisma.user.findFirstOrThrow({ where: { email: upper.toLowerCase() } });
  expect(u.email).toBe(upper.toLowerCase());
  expect(u.currency).toBe('TRY');
  const r2 = await api.post('/api/signup', { data: { email: upper.toLowerCase(), password: PASSWORD, name: 'X', companyName: 'X' } });
  expect(r2.status()).toBe(400);
  expect(await prisma.user.count({ where: { email: { equals: upper, mode: 'insensitive' } } })).toBe(1);
  await prisma.user.update({ where: { id: u.id }, data: { emailVerified: true } });
  const owner = await loggedIn(upper.toUpperCase()); // harf büyüklüğünden bağımsız giriş
  expect((await owner.get('/api/company')).status()).toBe(200);
  await owner.dispose(); await api.dispose();
  await prisma.user.delete({ where: { id: u.id } }).catch(() => {});
  await prisma.company.delete({ where: { id: u.companyId! } }).catch(() => {});
});

test('şifremi unuttum: kayıtlı olmayan e-postada da aynı nötr yanıt', async () => {
  const api = await newClient();
  const r = await api.post('/api/auth/forgot-password', { data: { email: `yok-${RUN}@example.test` } });
  expect(r.status()).toBe(200);
  const d = await r.json();
  expect(d.message).toContain('kayıtlıysa');
  expect(JSON.stringify(d)).not.toContain('kayıtlı değil');
  await api.dispose();
});

test('maliyet hesaplama: TL hammadde, USD hesaplamada kurla çevrilir', async () => {
  const A = await createCompany('rf-calc');
  await prisma.company.update({ where: { id: A.companyId }, data: { usdToTry: 40, eurToTry: 45 } });
  const m = await prisma.material.create({ data: { companyId: A.companyId, name: `TPR ${RUN}`, pricePerKg: 50, currency: 'TRY' } });
  const r = await A.owner.post('/api/calculations', { data: {
    name: `RF ${RUN}`, currency: 'USD', laborMethod: 'direct', laborCurrency: 'USD', laborCostPerPair: 0, paintCost: 0, profitMargin: 0, vatRate: 0,
    parts: [{ partName: 'Taban', materialId: m.id, grossWeight: 200, wasteRate: 5 }],
  } });
  expect(r.status(), await r.text()).toBeLessThan(300);
  const c = await r.json();
  // 200 g + %5 = 210 g × 50 TL/kg = 10,50 TL = 0,2625 USD (kur 40)
  expect(c.totalMaterialCost).toBeCloseTo(0.2625, 4);
});
