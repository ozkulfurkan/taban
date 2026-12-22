// Hammaddeci maliyet hesaplayıcısı: vade farkı. Çalıştırma: npm run test:unit
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calcResults, parseVade, vadeCarpani } from '../../lib/material-calc';

const close = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-9, `${a} ≠ ${b}`);

test('vade çarpanı basit faizdir', () => {
  close(vadeCarpani(4, 6), 1.24);
  close(vadeCarpani(4, 7), 1.28);
  close(vadeCarpani(2.5, 3), 1.075);
  assert.equal(vadeCarpani(0, 6), 1);
  assert.equal(vadeCarpani(4, 0), 1);
  assert.equal(vadeCarpani(-4, 6), 1);
  assert.equal(vadeCarpani(NaN, 6), 1);
});

test('2,40 $ KDV dahil maliyet: 6 ay → 2,976 $, 7 ay → 3,072 $', () => {
  // 1 kg × 2 USD KDV hariç, %20 KDV, kur 40 → 96 TL = 2,40 $ / kg
  const items = [{ qty: 1, currency: 'USD', unitPriceExVat: 2 }];
  const r6 = calcResults(items, 40, 45, 0.2, 0, 'TRY', 4, 6);
  close(r6.perKgUSD, 2.4);
  close(r6.vadeliPerKgUSD, 2.976);
  close(r6.vadeliPerKgTL, 119.04);
  assert.equal(r6.vadeli, true);
  close(calcResults(items, 40, 45, 0.2, 0, 'TRY', 4, 7).vadeliPerKgUSD, 3.072);
});

test('vade yoksa sonuç eskisiyle aynı', () => {
  const items = [{ qty: 10, currency: 'TRY', unitPriceExVat: 50 }, { qty: 5, currency: 'EUR', unitPriceExVat: 2 }];
  const r = calcResults(items, 40, 45, 0.2, 3, 'USD');
  close(r.totalWeight, 15);
  close(r.matCostExVat, 500 + 450);
  close(r.matCostInVat, 1140);
  close(r.laborTL, 3 * 15 * 40);
  close(r.perKgTL, (1140 + 1800) / 15);
  assert.equal(r.vadeli, false);
  close(r.vadeliPerKgTL, r.perKgTL);
});

test('vade alanı doğrulama', () => {
  assert.deepEqual(parseVade({ vadeOrani: '4,5', vadeAy: 6 }), { ok: true, vadeOrani: 4.5, vadeAy: 6 });
  assert.deepEqual(parseVade({}), { ok: true });
  assert.deepEqual(parseVade({ vadeOrani: null, vadeAy: '' }), { ok: true, vadeOrani: 0, vadeAy: 0 });
  assert.equal(parseVade({ vadeOrani: 101 }).ok, false);
  assert.equal(parseVade({ vadeOrani: -1 }).ok, false);
  assert.equal(parseVade({ vadeAy: 6.5 }).ok, false);
  assert.equal(parseVade({ vadeAy: 61 }).ok, false);
});
