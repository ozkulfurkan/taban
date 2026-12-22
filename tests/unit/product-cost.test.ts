import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calcProductCost, marginFromPrice, parseProductCost, priceFromMargin, type CostInput } from '../../lib/product-cost';
import { mixLayers, soleLayers } from '../../lib/cost-layers';
import { unnamedItem } from '../../lib/material-calc';

const base: CostInput = { currency: 'TRY', parts: [], labor: 0, laborCurrency: 'TRY', ciftPerKoli: 0, koliFiyati: 0, koliCurrency: 'TRY', extras: [] };
const rates = { usdToTry: 40, eurToTry: 50 };

test('çift maliyeti: fire, döviz, koli ve ek maliyet', () => {
  const c = calcProductCost({ ...base, parts: [{ name: 'Topuk', gramsPerPiece: 200, wasteRate: 10, price: 2, priceCurrency: 'USD' }],
    labor: 0.5, laborCurrency: 'EUR', ciftPerKoli: 10, koliFiyati: 30, extras: [{ name: 'Boya', amount: 2, currency: 'TRY' }] }, rates);
  assert.ok(Math.abs(c.material - 17.6) < 1e-9); // 0,22 kg × 2 $ × 40
  assert.equal(c.labor, 25);
  assert.equal(c.packaging, 3);
  assert.ok(Math.abs(c.total - 47.6) < 1e-9);
  assert.deepEqual(c.missingRates, []);
});

test('kur girilmemişse bildirilir; aynı dövizde kur gerekmez', () => {
  const p = [{ name: 'A', gramsPerPiece: 100, wasteRate: 0, price: 2, priceCurrency: 'USD' }];
  assert.deepEqual(calcProductCost({ ...base, parts: p }, { usdToTry: 1, eurToTry: 1 }).missingRates, ['USD']);
  assert.deepEqual(calcProductCost({ ...base, currency: 'USD', parts: p }, { usdToTry: 1, eurToTry: 1 }).missingRates, []);
});

test('marj ↔ fiyat', () => {
  assert.equal(priceFromMargin(30, 40), 50);
  assert.equal(priceFromMargin(30, 100), 0);
  assert.equal(marginFromPrice(30, 60), 50);
  assert.equal(marginFromPrice(30, 20), -50);
  assert.equal(marginFromPrice(30, 0), null);
});

test('API girdisi doğrulanır', () => {
  const ok = { name: 'T', currency: 'TRY', parts: [], extraCosts: [] };
  assert.equal(parseProductCost(ok).ok, true);
  for (const bad of [null, { ...ok, name: ' ' }, { ...ok, currency: 'GBP' }, { ...ok, unitPrice: -1 }, { ...ok, unitPrice: '12' }, { ...ok, parts: undefined },
    { ...ok, parts: [{ gramsPerPiece: 1, wasteRate: 101 }] }, { ...ok, extraCosts: [{ amount: 1, currency: 'X' }] }]) assert.equal(parseProductCost(bad).ok, false);
});

test('katmanlar: paylar 1 eder, renk satıra bağlıdır, fazlası "Diğer" olur', () => {
  const l = soleLayers({ labor: 1, packaging: 0, extra: 0, parts: [{ name: 'A', cost: 3 }] });
  assert.deepEqual(l.map(x => [x.label, x.slot, x.share]), [['İşçilik', 0, 0.25], ['A', 3, 0.75]]);
  const m = mixLayers(Array.from({ length: 12 }, (_, i) => ({ name: `M${i}`, qty: 1 })));
  assert.equal(m.length, 8);
  assert.deepEqual([m[7].label, m[7].value], ['Diğer bileşenler', 5]);
  assert.deepEqual(mixLayers([{ name: 'A', qty: 0 }]), []);
});

test('adsız dolu satır bulunur', () => {
  assert.equal(unnamedItem([{ name: 'A', qty: 1, unitPriceExVat: 1 }, { name: ' ', qty: 1, unitPriceExVat: 0 }]), 2);
  assert.equal(unnamedItem([{ name: '', qty: 0, unitPriceExVat: 0 }]), null);
});
