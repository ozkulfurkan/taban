import { test } from 'node:test';
import assert from 'node:assert/strict';
import { purchaseTotalRows, saleTotalRows } from '../../lib/doc-totals-rows';

const r = (rows: { label: string; amount: number }[]) => rows.map(x => [x.label, x.amount]);

test('satış: ara toplam + KDV = genel toplam', () => {
  assert.deepEqual(r(saleTotalRows({ subtotal: 2133.33, vatRate: 20, vatAmount: 426.67, total: 2560 })), [['Ara toplam', 2133.33], ['KDV (%20)', 426.67], ['Genel toplam', 2560]]);
});
test('satış: KDV yoksa ya da tutar tutmuyorsa yalnız genel toplam', () => {
  assert.deepEqual(r(saleTotalRows({ subtotal: 100, vatRate: 0, vatAmount: 0, total: 100 })), [['Genel toplam', 100]]);
  assert.deepEqual(r(saleTotalRows({ subtotal: 0, vatRate: 20, vatAmount: 20, total: 120 })), [['Genel toplam', 120]]);
});
test('satış: tevkifat, ihraç kayıtlı ve iade', () => {
  assert.deepEqual(r(saleTotalRows({ subtotal: 1000, vatRate: 20, vatAmount: 200, withholdingAmount: 100, total: 1100 })), [['Ara toplam', 1000], ['KDV (%20)', 200], ['Tevkifat', -100], ['Genel toplam', 1100]]);
  assert.deepEqual(r(saleTotalRows({ subtotal: 1000, vatRate: 20, vatAmount: 200, total: 1000 })), [['Ara toplam', 1000], ['KDV (%20) · tahsil edilmez', 200], ['Genel toplam', 1000]]);
  assert.deepEqual(r(saleTotalRows({ subtotal: -100, vatRate: 20, vatAmount: -20, total: -120 })), [['Ara toplam', -100], ['KDV (%20)', -20], ['Genel toplam', -120]]);
});
test('alış: tek oran yüzdeyle, birden çok oran yüzdesiz; fiyatsız kalemde yalnız genel toplam', () => {
  const line = (kgAmount: number, pricePerKg: number | null) => ({ kgAmount, pricePerKg });
  assert.deepEqual(r(purchaseTotalRows({ vatRate: 20, total: 2560, purchaseMaterials: [line(800, 2.66667)] })), [['Ara toplam', 2133.34], ['KDV (%20)', 426.66], ['Genel toplam', 2560]]);
  assert.deepEqual(r(purchaseTotalRows({ vatRate: 20, total: 230, purchaseMaterials: [line(1, 100), line(1, 100)] })), [['Ara toplam', 200], ['KDV', 30], ['Genel toplam', 230]]);
  assert.deepEqual(r(purchaseTotalRows({ vatRate: 20, total: 240, purchaseMaterials: [line(1, 100), line(1, null)] })), [['Genel toplam', 240]]);
  assert.deepEqual(r(purchaseTotalRows({ vatRate: 0, total: 100, purchaseMaterials: [line(1, 100)] })), [['Genel toplam', 100]]);
});
