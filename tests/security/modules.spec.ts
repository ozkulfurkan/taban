import { test, expect } from '@playwright/test';
import { prisma, createCompany, createUser, loggedIn, cleanup } from './helpers';

// B-4: modül seçimini yalnız firma yöneticisi değiştirir; geçersiz anahtarlar atılır; oturumda görünür.
test.afterAll(async () => { await cleanup(); });

test('modül seçimi: yönetici kaydeder, düzenleyici değiştiremez, oturuma yansır', async () => {
  const A = await createCompany('mod-a');
  const r = await A.owner.put('/api/company', { data: { disabledModules: ['fason', 'yok', 'personel', 'fason'] } });
  expect(r.status(), await r.text()).toBe(200);
  expect((await prisma.company.findUniqueOrThrow({ where: { id: A.companyId } })).disabledModules.sort()).toEqual(['fason', 'personel']);
  const s = await (await A.owner.get('/api/auth/session')).json();
  expect(s.user.disabledModules.sort()).toEqual(['fason', 'personel']);
  const ed = await loggedIn(await createUser(A.companyId, 'mod-ed', 'EDITOR', ['settings']));
  expect((await ed.put('/api/company', { data: { disabledModules: [] } })).status()).toBe(403);
  // Sayfa erişimi kapanmaz (yalnız menü)
  expect((await A.owner.get('/api/personnel')).status()).toBe(200);
  await ed.dispose();
});
