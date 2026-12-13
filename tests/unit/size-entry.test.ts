// G-27 B-1/B-6: sevkiyatta numara kutuları — boş kutu gönderilmez. Çalıştırma: npm run test:unit
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sizeAll, sizeSend, sizeTooMuch, sizeTotal } from '../../lib/size-entry';

const rs = { '38': 20, '39': 20, '40': 20 };

test('boş kutu 0 sayılır: yalnız yazılan numaralar gider', () => {
  const sv = { '38': '20', '39': '20' };
  assert.equal(sizeTotal(rs, sv), 40);
  assert.deepEqual(sizeSend(rs, sv), { '38': 20, '39': 20, '40': 0 });
  assert.equal(sizeTotal(rs, {}), 0);
});

test('eksi, harf ve ondalık 0 ya da tam sayıya iner', () => {
  assert.deepEqual(sizeSend(rs, { '38': '-5', '39': 'a', '40': '7.9' }), { '38': 0, '39': 0, '40': 7 });
});

test('Kalanın hepsi her numaraya kalanı yazar, kalanı 0 olanı atlar', () => {
  assert.deepEqual(sizeAll({ '38': 20, '39': 0, '40': 5 }), { '38': '20', '40': '5' });
  assert.equal(sizeTotal(rs, sizeAll(rs)), 60);
});

test('kalanın çok üstü uyarı verir, küçük fazla vermez', () => {
  assert.equal(sizeTooMuch(rs, { '38': '30' }), false); // +10 fazla: olağan
  assert.equal(sizeTooMuch(rs, { '38': '200' }), true);
  assert.equal(sizeTooMuch({ '38': 2 }, { '38': '12' }), false); // 2 kalan + 10
  assert.equal(sizeTooMuch({ '38': 2 }, { '38': '13' }), true);
});
