import test from 'node:test';
import assert from 'node:assert/strict';
import { unitCost } from '../../lib/reports/profit';
import { cleanCategory, expenseTotals } from '../../lib/expenses';
import { monthLabel, monthRange, shiftMonth, thisMonth, isMonth } from '../../lib/reports/period';

const part = (o: any = {}) => ({ id: 'x', name: 'Taban', materialId: 'm', gramsPerPiece: 500, wasteRate: 0, quantity: null, ...o });
const product = (o: any = {}) => ({ unit: 'çift', trackStock: true, currency: 'TRY', laborCostPerPair: 5, laborCurrency: 'TRY', ciftPerKoli: 0, koliFiyati: 0, koliCurrency: 'TRY', parts: [part()], extraCosts: [], ...o });
const ctx = (o: any = {}) => ({ materials: new Map([['m', { price: 2, currency: 'USD' }], ['n', { price: 100, currency: 'TRY' }], ['sıfır', { price: 0, currency: 'TRY' }]]), lastPurchase: null, rates: { usdToTry: 40, eurToTry: 45 }, ...o });

test('G-87: reçete maliyeti TL; satışta seçilen hammadde kullanılır', () => {
  assert.deepEqual(unitCost(product(), 'çift', null, ctx()), { cost: 45, source: 'recipe' }); // 0,5 kg × 2 USD × 40 + 5
  assert.deepEqual(unitCost(product(), 'Çift ', [{ partId: 'x', materialId: 'n' }], ctx()), { cost: 55, source: 'recipe' });
  assert.deepEqual(unitCost(product({ currency: 'USD' }), '', null, ctx()), { cost: 45, source: 'recipe' });
});

test('G-87: eksik bilgi "bilinmiyor" sayılır, düşük maliyet göstermez', () => {
  assert.equal(unitCost(null, 'çift', null, ctx()), null);
  assert.equal(unitCost(product(), 'kg', null, ctx()), null, 'birim farklı');
  assert.equal(unitCost(product({ parts: [part(), part({ id: 'y', materialId: null })] }), 'çift', null, ctx()), null, 'hammaddesi seçilmemiş parça');
  assert.equal(unitCost(product({ parts: [part({ materialId: 'sıfır' })] }), 'çift', null, ctx()), null, 'fiyatsız hammadde');
  assert.equal(unitCost(product(), 'çift', null, ctx({ rates: { usdToTry: 1, eurToTry: 1 } })), null, 'kur yok');
  assert.equal(unitCost(product({ parts: [] }), 'çift', null, ctx()), null, 'yalnız işçilik maliyet değildir');
});

test('G-87: al-sat ürününde son alış fiyatı + ek maliyet; hizmette kendi maliyeti', () => {
  const buy = { price: 3, currency: 'USD', unit: 'çift' };
  assert.deepEqual(unitCost(product({ parts: [] }), 'çift', null, ctx({ lastPurchase: buy })), { cost: 125, source: 'purchase' });
  assert.equal(unitCost(product({ parts: [] }), 'çift', null, ctx({ lastPurchase: { ...buy, unit: 'koli' } })), null);
  assert.equal(unitCost(product({ parts: [] }), 'çift', null, ctx({ lastPurchase: buy, rates: { usdToTry: 0, eurToTry: 0 } })), null);
  assert.deepEqual(unitCost(product({ parts: [], laborCostPerPair: 0, trackStock: false }), 'çift', null, ctx()), { cost: 0, source: 'service' });
});

test('G-87: kategori ve toplam', () => {
  assert.equal(cleanCategory('  kira '), 'Kira');
  assert.equal(cleanCategory('VERGİ/sgk'), 'Vergi/SGK');
  assert.equal(cleanCategory('Kargo  ücreti'), 'Kargo ücreti');
  assert.equal(cleanCategory('internet', ['Kira', 'İnternet']), 'İnternet');
  for (const x of ['', '   ', null, 5, 'a'.repeat(41)]) assert.equal(cleanCategory(x), null);
  assert.deepEqual(expenseTotals([{ amount: 0.1, currency: 'USD', category: 'Kira' }, { amount: 5, currency: 'TRY', category: 'Su' }, { amount: 0.2, currency: 'USD', category: 'Kira' }]),
    [{ currency: 'TRY', amount: 5, categories: [{ category: 'Su', amount: 5 }] }, { currency: 'USD', amount: 0.3, categories: [{ category: 'Kira', amount: 0.3 }] }]);
});

test('G-87: ay seçimi (İstanbul)', () => {
  assert.deepEqual(monthRange('2028-02'), { from: '2028-02-01', to: '2028-02-29' });
  assert.equal(shiftMonth('2026-01', -1), '2025-12');
  assert.equal(shiftMonth('2026-12', 1), '2027-01');
  assert.equal(thisMonth(new Date('2026-12-31T21:30:00Z')), '2027-01');
  assert.equal(monthLabel('2026-12'), 'Aralık 2026');
  assert.ok(isMonth('2026-09') && !isMonth('2026-13') && !isMonth('2026-9') && !isMonth(null));
});
