import { test, expect, APIRequestContext } from '@playwright/test';
import { Prisma } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { prisma, cleanup, createUser, loggedIn, email, RUN, PASSWORD } from './helpers';

// Yönetim panelinden firma silme: iki firmaya veritabanındaki her tablodan kayıt açılır, biri silinir.
// Silinenden hiçbir satır kalmamalı; diğer firmanın hiçbir satırı değişmemeli.
type Rows = Record<string, any>;
const models = Prisma.dmmf.datamodel.models;
const SHARED = ['LoginAttempt', 'ExchangeRate', 'PlatformSetting', 'CompanyLink', 'MaterialSupplierProduct'];
const db = (name: string) => (prisma as any)[name[0].toLowerCase() + name.slice(1)];
const enums = Object.fromEntries(Prisma.dmmf.datamodel.enums.map(e => [e.name, e.values[0].name]));

/** Tabloyu gerekli alanları ve kurulabilen tüm ilişkileriyle doldurur */
async function fill(m: (typeof models)[number], rows: Rows, tag: string) {
  const data: any = {};
  const fks = new Set<string>();
  for (const f of m.fields) {
    if (f.kind !== 'object' || !f.relationFromFields?.length) continue;
    fks.add(f.relationFromFields[0]);
    if (rows[f.type] && f.type !== m.name) data[f.relationFromFields[0]] = rows[f.type].id;
  }
  for (const f of m.fields) {
    if (f.kind === 'object' || fks.has(f.name) || f.isUpdatedAt) continue;
    if (f.name === 'companyId') { data.companyId = rows.Company.id; continue; }
    if (!f.isRequired || f.hasDefaultValue || f.isList) continue;
    data[f.name] = f.kind === 'enum' ? enums[f.type] : ({
      String: `${f.name}-${tag}`, Int: 1, Float: 1, Decimal: 1, Boolean: false, DateTime: new Date(), Json: {}, Bytes: Buffer.from('x'),
    } as any)[f.type];
  }
  return db(m.name).create({ data });
}
async function fullCompany(tag: string): Promise<Rows> {
  const rows: Rows = { Company: await prisma.company.create({ data: { name: `Silme ${tag}` } }) };
  let left = models.filter(m => m.name !== 'Company' && !SHARED.includes(m.name));
  while (left.length) {
    const waits = (m: (typeof models)[number], requiredOnly: boolean) => m.fields.some(f => f.kind === 'object' && f.relationFromFields?.length && f.type !== m.name
      && !rows[f.type] && !SHARED.includes(f.type) && (!requiredOnly || f.isRequired));
    const next = left.find(m => !waits(m, false)) ?? left.find(m => !waits(m, true));
    if (!next) throw new Error('kurulamayan tablo: ' + left.map(m => m.name));
    rows[next.name] = await fill(next, rows, tag);
    left = left.filter(m => m !== next);
  }
  return rows;
}
/** Satırı birincil anahtarıyla okur */
function read(name: string, row: any) {
  const m = models.find(x => x.name === name)!;
  const keys = m.primaryKey?.fields ?? [m.fields.find(f => f.isId)!.name];
  return db(name).findFirst({ where: Object.fromEntries(keys.map(k => [k, row[k]])) });
}

let admin: APIRequestContext;
let adminId = '';
test.beforeAll(async () => {
  const u = await prisma.user.create({ data: { email: email('purge-admin'), name: 'Yönetici', role: 'ADMIN', emailVerified: true, password: await bcrypt.hash(PASSWORD, 10) } });
  adminId = u.id;
  admin = await loggedIn(u.email);
});
test.afterAll(async () => { await prisma.user.deleteMany({ where: { id: adminId } }); await cleanup(); });
const del = (api: APIRequestContext, id: string, confirmName: unknown) => api.delete(`/api/admin/companies/${id}`, { data: { confirmName } });

test('dolu firma silinir: kendisinden satır kalmaz, diğer firmanın hiçbir satırı değişmez', async () => {
  const [a, b] = [await fullCompany(`a-${RUN}`), await fullCompany(`b-${RUN}`)];
  expect(Object.keys(a).length).toBe(models.length - SHARED.length);
  // Firma ağı iki yönde: bağlantı ve ürün eşlemesi silinen firmaya bağlı; siparişin kendisi satıcıda kalır
  const link = await prisma.companyLink.create({ data: { buyerCompanyId: a.Company.id, sellerCompanyId: b.Company.id, buyerSupplierId: a.Supplier.id, sellerCustomerId: b.Customer.id, status: 'ACCEPTED' as any } }).catch(() =>
    prisma.companyLink.create({ data: { buyerCompanyId: a.Company.id, sellerCompanyId: b.Company.id, buyerSupplierId: a.Supplier.id, sellerCustomerId: b.Customer.id } }));
  await prisma.soleOrder.update({ where: { id: b.SoleOrder.id }, data: { linkId: link.id } });
  // Firma değiştirmiş kullanıcı: diğer firmadaki hesaplaması ve destek kaydı orada kalır
  const calc = await prisma.soleCalculation.create({ data: { ...Object.fromEntries(Object.entries(b.SoleCalculation).filter(([k]) => k !== 'id')), userId: a.User.id } as any });
  const shared = { rates: await prisma.exchangeRate.count(), settings: await prisma.platformSetting.count() };
  const before: Rows = {};
  for (const [n, row] of Object.entries(b)) before[n] = await read(n, row);

  const info = await (await admin.get(`/api/admin/companies/${a.Company.id}`)).json();
  expect(info).toMatchObject({ name: a.Company.name, blocked: null });
  expect(info.counts.invoices).toBe(1);

  const r = await del(admin, a.Company.id, a.Company.name);
  expect(r.status(), await r.text()).toBe(200);

  for (const [n, row] of Object.entries(a)) expect(await read(n, row), `${n} silinmeli`).toBeNull();
  // companyId taşıyan hiçbir tabloda satır kalmamalı
  for (const m of models.filter(x => x.fields.some(f => f.name === 'companyId'))) {
    expect(await db(m.name).count({ where: { companyId: a.Company.id } }), m.name).toBe(0);
  }
  for (const [n, row] of Object.entries(before)) {
    const now = await read(n, row);
    if (n === 'SoleOrder') { expect(now.linkId).toBeNull(); expect({ ...now, linkId: null }).toEqual({ ...row, linkId: null }); }
    else expect(now, `${n} değişmemeli`).toEqual(row);
  }
  expect(await prisma.companyLink.count({ where: { id: link.id } })).toBe(0);
  expect((await prisma.soleCalculation.findUniqueOrThrow({ where: { id: calc.id } })).userId).toBe(b.User.id);
  expect(await prisma.exchangeRate.count()).toBeGreaterThanOrEqual(shared.rates);
  expect(await prisma.platformSetting.count()).toBeGreaterThanOrEqual(shared.settings);

  expect((await del(admin, a.Company.id, a.Company.name)).status()).toBe(404);
  expect((await del(admin, b.Company.id, b.Company.name)).status()).toBe(200);
});

test('yanlış ad, yetkisiz kullanıcı ve yönetici hesabı olan firma: hiçbir şey silinmez', async () => {
  const co = await prisma.company.create({ data: { name: `Korunan ${RUN}` } });
  const owner = await loggedIn(await createUser(co.id, 'purge-owner', 'COMPANY_OWNER'));
  expect((await del(owner, co.id, co.name)).status()).toBe(403);
  expect((await owner.get(`/api/admin/companies/${co.id}`)).status()).toBe(403);
  for (const name of ['', 'başka', undefined, null]) expect((await del(admin, co.id, name)).status()).toBe(400);
  const boss = await prisma.user.create({ data: { email: email('purge-boss'), role: 'ADMIN', companyId: co.id, password: 'x' } });
  const r = await del(admin, co.id, co.name);
  expect(r.status()).toBe(409);
  expect((await r.json()).error).toContain('platform yöneticisi');
  expect(await prisma.user.count({ where: { companyId: co.id } })).toBe(2);
  await prisma.user.delete({ where: { id: boss.id } });
  // Açık oturum firma silinince düşer
  expect((await del(admin, co.id, ` ${co.name} `)).status()).toBe(200);
  expect((await owner.get('/api/customers')).status()).toBe(401);
});
