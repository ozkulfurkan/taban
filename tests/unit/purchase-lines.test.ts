// Alış kalemi doğrulaması. Çalıştırma: npm run test:unit
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validatePurchaseLines } from '../../lib/purchase-lines';

test('0 fiyatlı kalemle alış geçerli (toplam 0)', () => {
  const v = validatePurchaseLines([{ materialId: 'm1', qty: 5, unitPrice: 0 }]);
  assert.equal(v.ok, true);
  assert.equal((v as any).total, 0);
});

test('negatif fiyat ve 0 miktar hâlâ reddedilir', () => {
  assert.equal(validatePurchaseLines([{ materialId: 'm1', qty: 5, unitPrice: -1 }]).ok, false);
  assert.equal(validatePurchaseLines([{ materialId: 'm1', qty: 0, unitPrice: 3 }]).ok, false);
});
