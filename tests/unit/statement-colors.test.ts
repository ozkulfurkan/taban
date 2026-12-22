// Ekstre hareket renkleri. Çalıştırma: npm run test:unit
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hareketGroup, hareketTone, legendTones, rowTones } from '../../lib/statement-colors';

test('hareket türleri doğru gruba düşer', () => {
  assert.equal(hareketGroup('Satış'), 'satis');
  assert.equal(hareketGroup('Alış'), 'alis');
  assert.equal(hareketGroup('Tahsilat'), 'tahsilat');
  assert.equal(hareketGroup('Çek'), 'tahsilat');
  assert.equal(hareketGroup('Ödeme'), 'odeme');
  assert.equal(hareketGroup('İade'), 'iade');
  assert.equal(hareketGroup('Alış İadesi'), 'iade');
  assert.equal(hareketGroup('Borç Fişi'), 'fis');
  assert.equal(hareketGroup('Alacak Fişi'), 'fis');
  assert.equal(hareketGroup('Bakiye Düzeltme'), 'duzeltme');
  assert.equal(hareketGroup('???'), 'diger');
  assert.equal(hareketGroup(''), 'diger');
  assert.equal(hareketGroup(undefined), 'diger');
});

test('alış, ödeme, satış ve tahsilat birbirinden farklı renkte', () => {
  const rows = ['Alış', 'Ödeme', 'Satış', 'Tahsilat'].map(h => hareketTone(h).row);
  assert.equal(new Set(rows).size, 4);
  const hex = ['Alış', 'Ödeme', 'Satış', 'Tahsilat'].map(h => hareketTone(h).hex.bg);
  assert.equal(new Set(hex).size, 4);
});

test('kalem alt satırları bağlı faturanın tonunu alır', () => {
  const t = rowTones([
    { id: 'a', hareket: 'Alış' },
    { id: 'a-item-0', hareket: '', isSubRow: true, parentId: 'a' },
    { id: 'p', hareket: 'Ödeme' },
  ]);
  assert.equal(t.get('a-item-0')!.group, 'alis');
  assert.equal(t.get('p')!.group, 'odeme');
});

test('lejant yalnız geçen türleri sabit sırayla verir', () => {
  const l = legendTones([{ hareket: 'Ödeme' }, { hareket: 'Alış' }, { hareket: '', isSubRow: true }, { hareket: 'Ödeme' }]);
  assert.deepEqual(l.map(x => x.group), ['alis', 'odeme']);
});
