// Fatura asortisi (G-26): toplam miktara eşitse saklanır; eski faturada sevk fişinden tamamlanır
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { invoiceSizes, sizesFromDispatch } from '../../lib/invoice-input';

test('asorti yalnız toplamı miktara eşitse kalır', () => {
  assert.deepEqual(invoiceSizes({ '40': 10, '41': 5 }, 15), { '40': 10, '41': 5 });
  assert.equal(invoiceSizes({ '40': 10, '41': 5 }, 16), undefined);
  assert.equal(invoiceSizes({ '40': 0 }, 0), undefined);
  assert.equal(invoiceSizes(null, 5), undefined);
});

test('eski fatura: ürün + miktar eşleşen fiş kalemi bir kez kullanılır', () => {
  const items = [{ productId: 'a', quantity: 10 }, { productId: 'a', quantity: 10 }, { productId: 'b', quantity: 3, sizes: { '1': 3 } }];
  const lines = [{ productId: 'a', qty: 10, sizes: { '40': 10 } }, { productId: 'a', qty: 10, sizes: { '41': 10 } }, { productId: 'b', qty: 3, sizes: { '2': 3 } }];
  const out = sizesFromDispatch(items, lines);
  assert.deepEqual(out.map(i => i.sizes), [{ '40': 10 }, { '41': 10 }, { '1': 3 }]);
  // Satışa çevrilmiş (invoiced) fiş kalemi faturada yoktur; eşleşmez
  assert.equal(sizesFromDispatch([{ productId: 'a', quantity: 10 }], [{ productId: 'a', qty: 10, sizes: { '40': 10 }, invoiced: true }])[0].sizes, undefined);
});
