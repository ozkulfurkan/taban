import test from 'node:test';
import assert from 'node:assert/strict';
import { changedPrice, parseRule, priceRow, ruleText, type PriceRule } from '../../lib/bulk-price';

const rule = (o: Partial<PriceRule> = {}): PriceRule => ({ mode: 'percent', direction: 'up', value: 10, rounding: 0.01, ...o });

test('G-86: yüzde, tutar ve yuvarlama', () => {
  const cases: Array<[number, Partial<PriceRule>, number]> = [
    [100, {}, 110], [96.25, {}, 105.88], [1.05, {}, 1.16], [0.1, { value: 5 }, 0.11], [19.99, { value: 0.5 }, 20.09],
    [96.25, { rounding: 0.1 }, 105.9], [96.25, { rounding: 0.5 }, 106], [96.25, { rounding: 1 }, 106], [95, { rounding: 1 }, 105],
    [100, { direction: 'down', value: 15 }, 85], [10, { mode: 'amount', value: 2.35 }, 12.35], [10, { mode: 'amount', direction: 'down', value: 2.35, rounding: 0.5 }, 7.5],
    [8.3333333, { value: 20 }, 10], [2.675, { value: 100 }, 5.35], [1.005, { mode: 'amount', value: 1 }, 2.01], [105, { value: 5, rounding: 0.5 }, 110.5],
  ];
  for (const [old, r, want] of cases) assert.equal(changedPrice(old, rule(r)), want, `${old} ${JSON.stringify(r)}`);
});

test('G-86: fiyatsız, sonucu 0 olan, aynı kalan ve başka dövizdeki satır atlanır', () => {
  const row = (old: number, currency = 'TRY') => ({ kind: 'product' as const, id: 'a', productId: 'a', code: null, name: 'A', customerName: null, currency, old });
  assert.equal(priceRow(row(0), rule(), null).skip, 'Fiyatı girilmemiş');
  assert.equal(priceRow(row(5), rule({ mode: 'amount', direction: 'down', value: 5 }), 'TRY').skip, 'Sonuç 0 ya da altı');
  assert.equal(priceRow(row(0.3), rule({ rounding: 1 }), null).skip, 'Sonuç 0 ya da altı');
  assert.equal(priceRow(row(5), rule({ value: 1, rounding: 0.5 }), null).skip, 'Fiyat aynı kalıyor');
  assert.equal(priceRow(row(5, 'USD'), rule({ mode: 'amount', value: 5 }), 'TRY').skip, 'Para birimi USD');
  assert.deepEqual([priceRow(row(5, 'USD'), rule(), null).new, priceRow(row(5, 'USD'), rule(), null).skip], [5.5, null]);
});

test('G-86: kural doğrulaması ve özeti', () => {
  const p = (o: any) => parseRule({ mode: 'percent', direction: 'up', value: '10', rounding: 0.01, ...o });
  assert.deepEqual(p({ value: '%12,5', rounding: '0.5' }), rule({ value: 12.5, rounding: 0.5 }));
  assert.deepEqual(p({ mode: 'amount', value: '1.250' }), rule({ mode: 'amount', value: 1250 }));
  for (const bad of [{ value: '' }, { value: 'abc' }, { value: 0 }, { value: -5 }, { value: 1001 }, { direction: 'down', value: 100 }, { rounding: 0.25 }, { mode: 'x' }, { direction: 'x' }]) assert.equal(typeof p(bad), 'string', JSON.stringify(bad));
  assert.equal(typeof parseRule(null), 'string');
  assert.equal(ruleText(rule({ value: 12.5, rounding: 0.5 })), '%12,5 artış, 0,50 katına yuvarlama');
  assert.equal(ruleText(rule({ mode: 'amount', direction: 'down', value: 5 }), 'USD'), '5 USD indirim');
});
