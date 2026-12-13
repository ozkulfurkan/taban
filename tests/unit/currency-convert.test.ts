// H-1: istemci ve sunucunun ortak döviz çevirisi. Çalıştırma: npm run test:unit
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { convertCurrency } from '../../lib/currency-convert';

const rates = { usdToTry: 40, eurToTry: 45 };
test('TL → USD/EUR ve geri, aynı para birimi', () => {
  assert.equal(convertCurrency(50, 'TRY', 'USD', rates), 1.25);
  assert.equal(convertCurrency(1.25, 'USD', 'TRY', rates), 50);
  assert.equal(convertCurrency(45, 'TRY', 'EUR', rates), 1);
  assert.equal(convertCurrency(9, 'EUR', 'USD', rates), 10.125);
  assert.equal(convertCurrency(7, 'USD', 'USD', rates), 7);
});
test('bilinmeyen para birimi ya da geçersiz kur → NaN', () => {
  assert.ok(Number.isNaN(convertCurrency(1, 'GBP', 'TRY', rates)));
  assert.ok(Number.isNaN(convertCurrency(1, 'USD', 'TRY', { usdToTry: 0, eurToTry: 45 })));
});
