// G-37: e-belge gönderiminde eksik müşteri / firma bilgilerinin yerinde girilmesi. Çalıştırma: npm run test:unit
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanFields } from '../../lib/einvoice/missing-save';
import { inlineComplete, isInline, missingBody } from '../../app/components/missing-fields-form';

test('cleanFields: boşlukları toplar, boş alanı atlar, VKN/TCKN ve uzunluğu doğrular', () => {
  assert.deepEqual(cleanFields({ address: '  Örnek   Cd.  5 ', city: '', taxId: '111 111 1110', district: null }, 'Müşterinin'), { data: { address: 'Örnek Cd. 5', taxId: '1111111110' } });
  assert.deepEqual(cleanFields(undefined, 'Firmanızın'), { data: {} });
  assert.match((cleanFields({ taxId: '123' }, 'Firmanızın') as any).error, /Firmanızın VKN/);
  assert.match((cleanFields({ city: 'x'.repeat(61) }, 'Müşterinin') as any).error, /en fazla 60/);
  assert.match((cleanFields({ city: 5 }, 'Müşterinin') as any).error, /geçersiz/);
  // Posta kodu: boşluklar atılır, 5 hane ve 01-81 il kodu
  assert.deepEqual(cleanFields({ postalCode: ' 34 160 ' }, 'Müşterinin'), { data: { postalCode: '34160' } });
  assert.match((cleanFields({ postalCode: '3416' }, 'Müşterinin') as any).error, /posta kodu 5 haneli/);
  assert.match((cleanFields({ postalCode: '99000' }, 'Firmanızın') as any).error, /Firmanızın posta kodu/);
  // Bilinmeyen alan yok sayılır
  assert.deepEqual(cleanFields({ name: 'Başka', email: 'a@b.c' }, 'Müşterinin'), { data: {} });
});

test('eksik formu: yalnız müşteri/firma alanları ekranda girilir; gövde ve tamamlık', () => {
  const missing = [
    { key: 'customer.city', label: 'İl', href: '/c' },
    { key: 'company.taxOffice', label: 'VD', href: '/s' },
    { key: 'invoice.exemptionCode', label: 'Kod', href: '/i' },
  ];
  assert.deepEqual(missing.map(isInline), [true, true, false]);
  assert.equal(inlineComplete(missing, { 'customer.city': 'Ankara' }), false);
  assert.equal(inlineComplete(missing, { 'customer.city': 'Ankara', 'company.taxOffice': ' ' }), false);
  assert.equal(inlineComplete(missing, { 'customer.city': 'Ankara', 'company.taxOffice': 'Merter' }), true);
  assert.deepEqual(missingBody({ 'customer.city': ' Ankara ', 'company.taxOffice': 'Merter', 'customer.district': '', 'x.y': 'z' }),
    { customer: { city: 'Ankara' }, company: { taxOffice: 'Merter' } });
});
