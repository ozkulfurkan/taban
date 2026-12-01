// G-17: siparişin hammadde ihtiyacı (kg). Çalıştırma: npm run test:unit
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { materialNeeds, orderJobs, partNeedKg } from '../../lib/material-needs';

test('parça ihtiyacı: gram × (1 + fire) × miktar', () => {
  assert.equal(partNeedKg({ gramsPerPiece: 200, wasteRate: 5 }, 250), 52.5); // 200 g × 1,05 × 250 = 52,5 kg
  assert.equal(partNeedKg({ gramsPerPiece: 0, wasteRate: 10 }, 100), 0);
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
