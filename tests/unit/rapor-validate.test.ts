// Test raporu PR-2: iletişim alanı kuralları (H-11), kâr marjı (H-9), alış KDV'si (H-7). Çalıştırma: npm run test:unit
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { contactError } from '../../lib/contact-validate';
import { calcSellingPrice } from '../../lib/helpers';
import { cleanVatRate, withVat } from '../../lib/purchase-lines';

test('telefon ve VKN/TCKN', () => {
  assert.equal(contactError({ phone: '+90 (532) 123-45-67', taxId: '1234567890' }), null);
  assert.equal(contactError({ phone: '', taxId: '' }), null);
  assert.equal(contactError({ taxId: '123 456 789 01' }), null); // 11 hane, boşluklu
  assert.match(contactError({ phone: 'abc-telefon' })!, /Telefon/);
  assert.match(contactError({ taxId: '12' })!, /10.*11/);
  assert.match(contactError({ taxId: '12345678AB' })!, /10.*11/);
});

test('kâr marjı 0–99; dışında tanımsız', () => {
  assert.equal(calcSellingPrice(80, 20), 100);
  assert.equal(calcSellingPrice(80, 0), 80);
  assert.ok(Number.isNaN(calcSellingPrice(80, 100)));
  assert.ok(Number.isNaN(calcSellingPrice(80, 150)));
  assert.ok(Number.isNaN(calcSellingPrice(80, -5)));
});

test('alış KDV oranı ve KDV dahil toplam', () => {
  assert.equal(cleanVatRate('20'), 20);
  assert.equal(cleanVatRate('1,5'), 1.5);
  assert.equal(cleanVatRate(150), 0);
  assert.equal(cleanVatRate(undefined), 0);
  assert.equal(withVat(100, 20), 120);
  assert.equal(withVat(31.5, 10), 34.65);
});
