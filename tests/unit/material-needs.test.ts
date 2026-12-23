// G-17: siparişin hammadde ihtiyacı (kg). Çalıştırma: npm run test:unit
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fitsPart, materialNeeds, materialUsage, orderJobs, partNeed } from '../../lib/material-needs';

test('parça ihtiyacı: gram × (1 + fire) × miktar', () => {
  assert.equal(partNeed({ gramsPerPiece: 200, wasteRate: 5 }, 250), 52.5); // 200 g × 1,05 × 250 = 52,5 kg
  assert.equal(partNeed({ gramsPerPiece: 0, wasteRate: 10 }, 100), 0);
});

test('hammadde başına toplam, seçilen hammadde, stok ve eksik', () => {
  const parts = [
    { id: 'p1', name: 'Taban', materialId: 'm1', gramsPerPiece: 300, wasteRate: 0 },
    { id: 'p2', name: 'Topuk', materialId: 'm1', gramsPerPiece: 100, wasteRate: 0 },
    { id: 'p3', name: 'Astar', materialId: 'm2', gramsPerPiece: 50, wasteRate: 10 },
  ];
  const mats = [{ id: 'm1', name: 'TERMO', stock: 50 }, { id: 'm2', name: 'EVA', stock: 100 }, { id: 'm3', name: 'TPR', stock: 1 }];
  // Topuk için siparişte TPR seçilmiş
  const r = materialNeeds([{ parts, qty: 250 }], [{ partId: 'p2', materialId: 'm3' }], mats);
  const by = Object.fromEntries(r.map(x => [x.name, x]));
  assert.equal(by.TERMO.requiredKg, 75);
  assert.equal(by.TERMO.shortKg, 25);
  assert.equal(by.TPR.requiredKg, 25);
  assert.equal(by.TPR.shortKg, 24);
  assert.equal(by.EVA.requiredKg, 13.75);
  assert.equal(by.EVA.shortKg, 0);
});

test('paket sipariş: kalem kalem ürün reçetesi', () => {
  const order = {
    orderItems: [{ productId: 'a', totalQuantity: 100 }, { productId: 'b', totalQuantity: 50 }],
    itemProducts: [
      { id: 'a', parts: [{ id: 'x', materialId: 'm1', gramsPerPiece: 100, wasteRate: 0 }] },
      { id: 'b', parts: [{ id: 'y', materialId: 'm1', gramsPerPiece: 200, wasteRate: 0 }] },
    ],
    totalQuantity: 150,
  };
  const r = materialNeeds(orderJobs(order), null, [{ id: 'm1', name: 'TERMO', stock: 0 }]);
  assert.equal(r[0].requiredKg, 20); // 100×0,1 + 50×0,2
});

test('miktarlı satır hammaddenin kendi biriminde; değiştirilen hammadde kullanılır', () => {
  assert.ok(Math.abs(partNeed({ gramsPerPiece: 0, wasteRate: 10, quantity: 2 }, 50) - 110) < 1e-9);
  assert.equal(partNeed({ gramsPerPiece: 500, wasteRate: 0, quantity: 0 }, 50), 0); // 0 miktar grama dönmez
  const parts = [{ id: 'p1', materialId: 'm1', gramsPerPiece: 0, wasteRate: 0, quantity: 2 }, { id: 'p2', materialId: 'm3', gramsPerPiece: 100, wasteRate: 0, quantity: null }];
  const mats = [{ id: 'm1', name: 'Keten', unit: 'metre', stock: 5 }, { id: 'm2', name: 'Pamuk', unit: 'metre', stock: 5 }, { id: 'm3', name: 'Dolgu', stock: 5 }];
  assert.deepEqual(materialNeeds([{ parts, qty: 10 }], [{ partId: 'p1', materialId: 'm2' }], mats).map(n => [n.name, n.requiredKg, n.unit, n.shortKg]), [['Pamuk', 20, 'metre', 15], ['Dolgu', 1, 'kg', 0]]);
  assert.deepEqual(Array.from(materialUsage([{ productId: 'x', quantity: 3, partVariantsData: [{ partId: 'p1', materialId: 'm2' }] }, { productId: null, quantity: 9 }], () => parts)).map(([id, n]) => [id, Math.round(n * 1000) / 1000]), [['m2', 6], ['m3', 0.3]]);
  assert.deepEqual([fitsPart(parts[0], mats[0], mats[1]), fitsPart(parts[0], mats[0], mats[2]), fitsPart(parts[1], mats[2], mats[0])], [true, false, false]);
});
