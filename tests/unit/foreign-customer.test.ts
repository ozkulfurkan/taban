// Yurt dışı müşteri: ülke listesi, çıktı adresi, giriş doğrulaması, e-belge kuralları. Çalıştırma: npm run test:unit
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { countryCode, countryName, isTurkey, printCustomer, FOREIGN_BUYER_VKN } from '../../lib/countries';
import { partyInputError } from '../../lib/party-input';
import { missingFields } from '../../lib/einvoice/send';
import { buildInvoiceUbl } from '../../lib/einvoice/invoice-ubl';
import type { DocInput } from '../../lib/einvoice/invoice-doc';

test('ülke: ad ve kod eşlemesi, Türkiye tanıma', () => {
  assert.equal(countryCode('Almanya'), 'DE');
  assert.equal(countryCode('almanya'), 'DE');
  assert.equal(countryCode('Irak'), 'IQ');
  assert.equal(countryCode('Türkiye'), 'TR');
  assert.equal(countryCode('Atlantis'), null);
  assert.equal(isTurkey(''), true);
  assert.equal(isTurkey(null as any), true);
  assert.equal(isTurkey('Turkey'), true);
  assert.equal(isTurkey('Rusya'), false);
  assert.equal(countryName(' almanya '), 'Almanya');
  assert.equal(countryName('Atlantis'), 'Atlantis');
  assert.equal(FOREIGN_BUYER_VKN, '2222222222');
});

test('çıktı: yurt dışında adres "şehir / ülke" ile, etiket Tax No', () => {
  assert.deepEqual(printCustomer({ name: 'A', address: 'X Cd.', taxId: '1234567890' }), { name: 'A', address: 'X Cd.', taxId: '1234567890', taxLabel: 'VKN' });
  assert.deepEqual(printCustomer({ name: 'B GmbH', address: 'Hauptstr. 1', taxId: 'DE123', isForeign: true, city: 'Berlin', country: 'Almanya' }),
    { name: 'B GmbH', address: 'Hauptstr. 1, Berlin / Almanya', taxId: 'DE123', taxLabel: 'Tax No' });
  assert.equal(printCustomer({ name: 'C', isForeign: true, country: 'Irak' }).address, 'Irak');
});

test('müşteri girişi: yurt dışında ülke zorunlu, posta kodu serbest', () => {
  assert.equal(partyInputError({ name: 'B GmbH', isForeign: true, country: 'Almanya', postalCode: '10115-AB' }), null);
  assert.match(partyInputError({ name: 'B GmbH', isForeign: true, country: '' }) ?? '', /ülke/i);
  assert.match(partyInputError({ name: 'B GmbH', isForeign: true, country: 'Türkiye' }) ?? '', /Türkiye/);
  assert.match(partyInputError({ name: 'A', postalCode: '10115-AB' }) ?? '', /posta/i);
  assert.match(partyInputError({ name: 'A', isForeign: 'evet' }) ?? '', /./);
});

const inv = (customer: Record<string, unknown>) => ({
  id: 'i1', date: new Date(), items: [{ id: 'x', gtip: null }], isReturn: false, einvoiceScenario: 'TEMEL', withholdingCode: null, withholdingRate: null, einvoiceType: 'SATIS', vatRate: 20, exemptionCode: null,
  customer: { id: 'c1', name: 'B GmbH', taxId: null, taxOffice: null, address: 'Hauptstr. 1', city: 'Berlin', district: null, country: 'Almanya', isForeign: true, ...customer },
  company: { taxId: '1234567890', address: 'Deneme Sk. 1', taxOffice: 'Merter', city: 'İstanbul', district: 'Güngören' },
}) as any;

test('e-belge eksikleri: yurt dışında VKN, vergi dairesi, ilçe aranmaz; ülke ve şehir aranır', () => {
  const keys = (x: any) => missingFields(x).map(m => m.key).filter(k => k.startsWith('customer.'));
  assert.deepEqual(keys(inv({})), []);
  assert.deepEqual(keys(inv({ country: 'Türkiye', city: '' })), ['customer.country', 'customer.city']);
  assert.deepEqual(keys(inv({ isForeign: false })), ['customer.taxId', 'customer.district']);
});

test('UBL: ülke kodu IdentificationCode olarak yazılır', () => {
  const doc: DocInput = {
    documentNo: 'ARS2026000000001', uuid: '0f0e0d0c-1111-4222-8333-444455556666', kind: 'EARSIV', isReturn: false,
    issuedAt: new Date('2026-12-10T08:30:00.000Z'), currency: 'EUR', exchangeRate: 48.5, vatRate: 0,
    sender: { taxId: '1234567890', name: 'Deneme Taban A.Ş.', taxOffice: 'Merter', address: 'Deneme Sk. 1', city: 'İstanbul', district: 'Güngören' },
    receiver: { taxId: FOREIGN_BUYER_VKN, name: 'B GmbH', address: 'Hauptstr. 1', city: 'Berlin', district: 'Berlin', country: 'Almanya' },
    lines: [{ name: 'Kauçuk taban', quantity: 10, unit: 'çift', unitPrice: 5 }],
  } as any;
  const x = buildInvoiceUbl(doc);
  assert.match(x, /<cbc:IdentificationCode>DE<\/cbc:IdentificationCode>\s*<cbc:Name>Almanya<\/cbc:Name>/);
  assert.match(x, /<cbc:IdentificationCode>TR<\/cbc:IdentificationCode>/);
  assert.match(x, /2222222222/);
});

test('iletişim: yurt dışında vergi no serbest metin', async () => {
  const { contactError } = await import('../../lib/contact-validate');
  assert.equal(contactError({ taxId: 'DE 123 456 789', isForeign: true }), null);
  assert.match(contactError({ taxId: 'x'.repeat(41), isForeign: true }) ?? '', /40/);
  assert.match(contactError({ taxId: 'DE123' }) ?? '', /10/);
});
