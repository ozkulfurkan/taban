// Birim tablosu ve firma profilleri. Çalıştırma: npm run test:unit
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ALL_UNIT_KEYS, UNITS, cleanUnit, unitCode, unitEn, unitFromCode, unitOptions } from '../../lib/units';
import { cleanQuantity, unitDecimals } from '../../lib/order-units';
import { MATERIAL_UNITS, isMaterialUnit } from '../../lib/material-units';
import { COMPANY_PROFILES, COMPANY_TYPES, buysProducts, companyProfile, isCompanyType } from '../../lib/company-profile';
import { cleanModules } from '../../lib/modules';
import { suggest, unitFactor } from '../../lib/einvoice/item-match';
import { buildNav, navLinks, type NavUser } from '../../lib/nav-groups';

test('her birimin kodu, İngilizcesi ve ondalık kuralı var; kod ve yazım tekrar etmez', () => {
  assert.equal(new Set(UNITS.map(u => u.key)).size, UNITS.length);
  assert.equal(new Set(UNITS.map(u => u.code)).size, UNITS.length);
  const names = UNITS.flatMap(u => [u.key, ...(u.aliases ?? [])]);
  assert.equal(new Set(names).size, names.length);
  for (const u of UNITS) {
    assert.match(u.code, /^[A-Z0-9]{2,3}$/, u.key);
    assert.equal(unitFromCode(unitCode(u.key)), u.key, u.key);
    assert.ok(unitEn(u.key), u.key);
    assert.equal(unitDecimals(u.key), u.decimal ? 3 : 0, u.key);
    assert.equal(cleanQuantity('1,5', u.key), u.decimal ? 1.5 : null, u.key);
    assert.equal(cleanQuantity('2', u.key), 2, u.key);
  }
});

test('GİB birim kodları (UBL-TR Kod Listeleri v1.43 + şematron UnitCodeList)', () => {
  const want: Record<string, string> = {
    adet: 'C62', 'çift': 'PR', 'takım': 'SET', paket: 'PA', kutu: 'BX', koli: 'CT', 'düzine': 'DZN', rulo: 'RO', top: 'BT',
    kg: 'KGM', gr: 'GRM', ton: 'TNE', lt: 'LTR', ml: 'MLT', 'm³': 'MTQ', metre: 'MTR', cm: 'CMT', 'm²': 'MTK', 'dm²': 'DMK',
    saat: 'HUR', 'gün': 'DAY', ay: 'MON',
  };
  assert.deepEqual(Object.fromEntries(UNITS.map(u => [u.key, u.code])), want);
});

test('litre/lt, gram/gr ve büyük harfli yazımlar aynı birimdir; tanınmayan reddedilir', () => {
  for (const [a, b] of [['Litre', 'lt'], ['GRAM', 'gr'], ['Kilogram', 'kg'], ['m2', 'm²'], [' Adet ', 'adet'], ['ÇİFT', 'çift'], ['LİTRE', 'lt']]) assert.equal(cleanUnit(a), b);
  for (const bad of ['furlong', '', null, 5, {}]) assert.equal(cleanUnit(bad), null);
  assert.equal(unitCode('furlong'), 'C62');
  assert.equal(unitFactor('lt', 'ml'), 1000);
  assert.equal(unitFactor('düzine', 'adet'), 12);
  assert.equal(unitFactor('koli', 'adet'), null);
});

test('seçim listesi: gruplu, kaydın eski birimi kaybolmaz', () => {
  const keys = (o: ReturnType<typeof unitOptions>) => o.flatMap(g => g.units.map(u => u.key));
  assert.deepEqual(keys(unitOptions(ALL_UNIT_KEYS)).sort(), [...ALL_UNIT_KEYS].sort());
  assert.ok(keys(unitOptions(ALL_UNIT_KEYS, 'tabaka')).includes('tabaka'));
  assert.deepEqual(MATERIAL_UNITS.slice(0, 9), ['kg', 'gr', 'ton', 'lt', 'metre', 'cm', 'm²', 'adet', 'paket']);
  assert.ok(isMaterialUnit('dm²') && !isMaterialUnit('saat'));
});

test('taban üreticisi ve hammaddecinin birimleri değişmedi', () => {
  const sole = companyProfile('SOLE_MANUFACTURER'), mat = companyProfile('MATERIAL_SUPPLIER');
  assert.deepEqual([sole.units, sole.editUnits, sole.defaultUnit], [['çift', 'adet', 'kg', 'metre', 'paket'], ['çift', 'adet', 'kg', 'ton', 'lt', 'metre', 'paket'], 'çift']);
  assert.deepEqual([mat.units, mat.defaultUnit], [['kg', 'ton', 'lt', 'adet'], 'kg']);
  assert.ok(sole.recipe && !sole.calculator && !mat.recipe && mat.calculator);
  for (const p of [sole, mat]) assert.ok(p.shore && p.costCurrency === 'USD' && !p.disabledModules.length);
  assert.equal(companyProfile(undefined).type, 'SOLE_MANUFACTURER');
});

test('yeni tipler bütün birimleri sunar; profiller geçerli', () => {
  assert.equal(COMPANY_PROFILES.length, COMPANY_TYPES.length);
  for (const p of COMPANY_PROFILES) {
    assert.ok(p.units.includes(p.defaultUnit));
    for (const x of [...p.units, ...p.editUnits]) assert.equal(cleanUnit(x), x);
    assert.deepEqual(cleanModules([...p.disabledModules]), [...p.disabledModules]);
  }
  for (const t of ['SHOE_MANUFACTURER', 'GENERAL_MANUFACTURER', 'TRADE_SERVICE']) assert.deepEqual(companyProfile(t).units, ALL_UNIT_KEYS);
  assert.ok(!isCompanyType('ADMIN') && !isCompanyType(null));
  assert.deepEqual(COMPANY_TYPES.filter(t => buysProducts(t)), ['TRADE_SERVICE']);
});

test('al-sat firmasının menüsü: maliyet ve hammadde yok; hammadde yalnız kayıt varsa', () => {
  const hrefs = (u: NavUser) => navLinks(buildNav(u).main).map(l => l.href);
  const trade: NavUser = { role: 'COMPANY_OWNER', companyType: 'TRADE_SERVICE', disabledModules: ['fason', 'numune'] };
  const h = hrefs(trade);
  for (const x of ['/maliyet', '/materials', '/hesaplayici', '/subcontractors', '/samples']) assert.ok(!h.includes(x), x);
  assert.ok(h.includes('/products'));
  assert.ok(hrefs({ ...trade, hasMaterials: true }).includes('/materials'));
  assert.ok(hrefs({ ...trade, disabledModules: [] }).includes('/subcontractors'));
  const sole = hrefs({ role: 'COMPANY_OWNER' });
  for (const t of ['SHOE_MANUFACTURER', 'GENERAL_MANUFACTURER']) assert.deepEqual(hrefs({ role: 'COMPANY_OWNER', companyType: t }), sole);
});

test('gelen faturada yeni kalem: al-sat firmasında ürün, diğerlerinde hammadde', () => {
  const line = { i: 1, name: 'Pamuklu kumaş', code: null, qty: 10, unitCode: 'MTR', net: 100 } as any;
  assert.equal(suggest(line, [], [], []).action, 'new');
  assert.equal(suggest(line, [], [], [], 'newProduct').action, 'newProduct');
});
