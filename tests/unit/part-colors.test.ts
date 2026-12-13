// Parça bazında renk: slotlar, birleştirme / ayırma, fatura açıklamasındaki renk. Çalıştırma: npm run test:unit
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { colorSlots, descriptionWithColor, joinPartColors, splitDescriptionColor, splitPartColors } from '../../lib/part-colors';

test('tek parçalı ya da parçasız üründe tek renk', () => {
  assert.deepEqual(colorSlots(null), []);
  assert.deepEqual(colorSlots({ parts: [] }), []);
  assert.deepEqual(colorSlots({ parts: [{ name: 'Taban' }] }), []);
  assert.equal(joinPartColors([], [' Siyah ']), 'Siyah');
  assert.deepEqual(splitPartColors('Siyah', []), ['Siyah']);
});

test('çok parçalı üründe parça sırasıyla slotlar; aynı ad ve boş ad', () => {
  assert.deepEqual(colorSlots({ parts: [{ name: '2.RENK', sortOrder: 1 }, { name: '1.RENK', sortOrder: 0 }] }), ['1.RENK', '2.RENK']);
  assert.deepEqual(colorSlots({ parts: [{ name: 'Taban' }, { name: 'taban' }, { name: '' }] }), ['Taban', 'taban (2)', '3. parça']);
  // Ayraç karakterleri parça adından atılır (metin geri ayrılabilsin)
  assert.deepEqual(colorSlots({ parts: [{ name: 'Üst: Kenar' }, { name: 'Alt/İç' }] }), ['Üst Kenar', 'Alt İç']);
});

test('birleştir ve geri ayır', () => {
  const slots = ['1.RENK', '2.RENK'];
  const text = joinPartColors(slots, ['Siyah', 'Beyaz']);
  assert.equal(text, '1.RENK: Siyah / 2.RENK: Beyaz');
  assert.deepEqual(splitPartColors(text, slots), ['Siyah', 'Beyaz']);
  // Boş parça yazılmaz, yine doğru yere ayrılır
  assert.equal(joinPartColors(slots, ['', 'Kahve']), '2.RENK: Kahve');
  assert.deepEqual(splitPartColors('2.RENK: Kahve', slots), ['', 'Kahve']);
  // Büyük / küçük harf ve boşluk farkı
  assert.deepEqual(splitPartColors('1.renk:Siyah / 2.RENK :  Beyaz', slots), ['Siyah', 'Beyaz']);
  // Eski tek renkli kayıt ilk parçaya düşer
  assert.deepEqual(splitPartColors('Siyah', slots), ['Siyah', '']);
  assert.deepEqual(splitPartColors('', slots), ['', '']);
});

test('fatura açıklamasındaki renk', () => {
  assert.deepEqual(splitDescriptionColor('KT-01 · Klasik Taban · 1.RENK: Siyah / 2.RENK: Beyaz', 'Klasik Taban'),
    { prefix: 'KT-01 · Klasik Taban', color: '1.RENK: Siyah / 2.RENK: Beyaz' });
  assert.deepEqual(splitDescriptionColor('Klasik Taban — Siyah', 'Klasik Taban'), { prefix: 'Klasik Taban', color: 'Siyah' });
  assert.deepEqual(splitDescriptionColor('Klasik Taban', 'Klasik Taban'), { prefix: 'Klasik Taban', color: '' });
  assert.deepEqual(splitDescriptionColor('Elle yazılmış kalem', 'Klasik Taban'), { prefix: 'Elle yazılmış kalem', color: '' });
  assert.equal(descriptionWithColor('Klasik Taban', ' Siyah '), 'Klasik Taban · Siyah');
  assert.equal(descriptionWithColor('Klasik Taban', ''), 'Klasik Taban');
});
