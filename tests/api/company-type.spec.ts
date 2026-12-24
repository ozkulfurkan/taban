// Firma tipleri: kayıt, ayarlar, ürün birimleri.
import { test, expect } from '@playwright/test';
import * as XLSX from 'xlsx';
import { RUN, createCompany, newClient, prisma } from '../security/helpers';
import { COMPANY_TYPES, companyProfile } from '../../lib/company-profile';
import { ALL_UNIT_KEYS } from '../../lib/units';

test.describe.configure({ mode: 'serial' });

const signup = async (ip: string, body: Record<string, unknown>) => {
  const api = await newClient();
  // Kayıt sınırı (dakikada 5) adres başınadır; testler birbirini kilitlemesin
  return api.post('/api/signup', { data: { password: 'Deneme1234', name: 'Test', ...body }, headers: { 'x-forwarded-for': ip } });
};

test('5 tiple kayıt: tip ve kapalı modüller yazılır; geçersiz tip reddedilir, tipsiz istek taban üreticisidir', async () => {
  for (let i = 0; i < COMPANY_TYPES.length; i++) {
    const type = COMPANY_TYPES[i];
    const companyName = `Tip ${type} ${RUN}`;
    const res = await signup(`10.78.0.${i + 1}`, { email: `tip-${i}-${RUN}@example.test`, companyName, companyType: type });
    expect(res.status(), await res.text()).toBe(201);
    const c = await prisma.company.findFirstOrThrow({ where: { name: companyName } });
    expect([c.companyType, c.disabledModules]).toEqual([type, [...companyProfile(type).disabledModules]]);
  }
  const bad = await signup('10.78.1.1', { email: `kotu-${RUN}@example.test`, companyName: `Kötü ${RUN}`, companyType: 'BAKKAL' });
  expect(bad.status()).toBe(400);
  expect(await prisma.company.count({ where: { name: `Kötü ${RUN}` } })).toBe(0);
  const old = await signup('10.78.1.2', { email: `eski-${RUN}@example.test`, companyName: `Eski ${RUN}` });
  expect(old.status()).toBe(201);
  expect((await prisma.company.findFirstOrThrow({ where: { name: `Eski ${RUN}` } })).companyType).toBe('SOLE_MANUFACTURER');
});

test('al-sat firması: tip değişimi, bütün birimlerle ürün, birim koruması, Excel', async () => {
  const t = await createCompany(`tip-${RUN}`);
  expect((await t.owner.put('/api/company', { data: { companyType: 'BAKKAL' } })).status()).toBe(400);
  expect((await t.owner.put('/api/company', { data: { companyType: 'TRADE_SERVICE' } })).ok()).toBeTruthy();
  const session = await (await t.owner.get('/api/auth/session')).json();
  expect([session.user.companyType, session.user.hasMaterials]).toEqual(['TRADE_SERVICE', false]);

  for (const unit of ALL_UNIT_KEYS) {
    const r = await t.owner.post('/api/products', { data: { name: `Ürün ${unit}`, unit, stock: '1' } });
    expect(r.ok(), unit).toBeTruthy();
    expect((await r.json()).unit).toBe(unit);
  }
  const p = await (await t.owner.post('/api/products', { data: { name: 'Zeytinyağı', unit: 'Litre' } })).json();
  expect([p.unit, p.currency, p.laborCurrency]).toEqual(['lt', 'TRY', 'TRY']);
  expect((await (await t.owner.post('/api/products', { data: { name: 'Birimsiz' } })).json()).unit).toBe('adet');
  expect((await t.owner.post('/api/products', { data: { name: 'Kötü', unit: 'furlong' } })).status()).toBe(400);

  // Listede olmayan eski birim değişmediyse korunur, yeni tanınmayan birim reddedilir
  await prisma.product.update({ where: { id: p.id }, data: { unit: 'tabaka' } });
  const put = (unit?: string) => t.owner.put(`/api/products/${p.id}`, { data: { name: 'Zeytinyağı', unit, unitPrice: 5, currency: 'TRY' } });
  expect((await put('tabaka')).ok()).toBeTruthy();
  expect((await put('furlong')).status()).toBe(400);
  expect((await prisma.product.findUniqueOrThrow({ where: { id: p.id } })).unit).toBe('tabaka');
  expect((await put('ml')).ok()).toBeTruthy();
  expect((await prisma.product.findUniqueOrThrow({ where: { id: p.id } })).unit).toBe('ml');

  const ws = XLSX.utils.aoa_to_sheet([['Ürün Kodu', 'Ürün Adı', 'Birim Fiyat', 'Stok', 'Birim', 'Para Birimi'],
    ['X1', 'Kumaş', 10, 5, 'Metre', 'TRY'], ['X2', 'Vida', 1, 5, '', 'TRY'], ['X3', 'Bilinmez', 1, 5, 'furlong', 'TRY']]);
  const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'a');
  const imp = await (await t.owner.post('/api/products/import', { multipart: { file: { name: 'a.xlsx', mimeType: 'application/octet-stream', buffer: XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) } } })).json();
  expect([imp.created, imp.skipped]).toEqual([2, 1]);
  expect(imp.errors[0]).toContain('furlong');
  const units = await prisma.product.findMany({ where: { companyId: t.companyId, code: { in: ['X1', 'X2'] } }, orderBy: { code: 'asc' }, select: { unit: true } });
  expect(units.map(u => u.unit)).toEqual(['metre', 'adet']);

  await prisma.material.create({ data: { companyId: t.companyId, name: 'Eski hammadde', pricePerKg: 1 } });
  expect((await (await t.owner.get('/api/auth/session')).json()).user.hasMaterials).toBe(true);
});
