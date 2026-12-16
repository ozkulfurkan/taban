// e-Fatura İHRACAT senaryosu: tür kuralları, ihracat alanları ve UBL yapısı (GİB İhracat Kılavuzu). Çalıştırma: npm run test:unit
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CUSTOMS_ALIAS, CUSTOMS_PARTY, parseEInvoiceTax, parseExportInfo } from '../../lib/einvoice/codes';
import { buildInvoiceUbl, invoiceProfile } from '../../lib/einvoice/invoice-ubl';
import { missingFields } from '../../lib/einvoice/send';
import type { DocInput } from '../../lib/einvoice/invoice-doc';

test('İHRACAT senaryosu: tür ISTISNA ve 301 zorunlu, iade kesilemez', () => {
  const r = parseEInvoiceTax({ einvoiceScenario: 'IHRACAT', einvoiceType: 'SATIS', exemptionCode: '302' });
  assert.ok(r.ok);
  assert.deepEqual(r.ok && [r.tax.einvoiceScenario, r.tax.einvoiceType, r.tax.exemptionCode], ['IHRACAT', 'ISTISNA', '301']);
  assert.equal(parseEInvoiceTax({ einvoiceScenario: 'IHRACAT' }, {}, true).ok, false);
  assert.equal(parseEInvoiceTax({ einvoiceScenario: 'GUMRUK' }).ok, false);
});

test('ihracat alanları: kod listeleri ve kap adedi doğrulanır', () => {
  const ok = parseExportInfo({ exportDeliveryTerms: 'fob', exportTransportMode: '3', exportPackageType: 'ct', exportPackageCount: '12' });
  assert.deepEqual(ok, { ok: true, info: { deliveryTerms: 'FOB', transportMode: '3', packageType: 'CT', packageCount: 12 } });
  assert.equal(parseExportInfo({ exportDeliveryTerms: 'XYZ' }).ok, false);
  assert.equal(parseExportInfo({ exportTransportMode: '6' }).ok, false);
  assert.equal(parseExportInfo({ exportPackageType: 'ZZ' }).ok, false);
  assert.equal(parseExportInfo({ exportPackageCount: 0 }).ok, false);
  assert.equal(parseExportInfo({ exportPackageCount: 1.5 }).ok, false);
  // Boş alanlar null (eksik kontrolü gönderimde)
  assert.deepEqual(parseExportInfo({}), { ok: true, info: { deliveryTerms: null, transportMode: null, packageType: null, packageCount: null } });
  // Gövdede yoksa satıştaki değer
  assert.equal((parseExportInfo({}, { exportDeliveryTerms: 'CIF' }) as any).info.deliveryTerms, 'CIF');
});

const doc: DocInput = {
  documentNo: 'SEF2026000000010', uuid: '0f0e0d0c-1111-4222-8333-444455556666', kind: 'EFATURA', isReturn: false,
  issuedAt: new Date('2026-12-10T08:30:00.000Z'), currency: 'EUR', exchangeRate: 48.5, vatRate: 0,
  scenario: 'IHRACAT', type: 'ISTISNA', exemption: { code: '301', reason: 'Mal ihracatı istisnası' }, alias: CUSTOMS_ALIAS,
  sender: { taxId: '1234567890', name: 'Deneme Taban A.Ş.', taxOffice: 'Merter', address: 'Deneme Sk. 1', city: 'İstanbul', district: 'Güngören' },
  receiver: { ...CUSTOMS_PARTY },
  buyer: { taxId: 'DE 000 000 000', name: 'Deneme GmbH', address: 'Musterstr. 1', city: 'Berlin', district: 'Berlin', postalCode: '10115', country: 'Almanya' },
  exportInfo: { deliveryTerms: 'FOB', transportMode: '3', packageType: 'CT', packageCount: 12 },
  lines: [
    { name: 'Kauçuk taban', quantity: 100, unit: 'çift', unitPrice: 5, gtip: '640620100000' },
    { name: 'Termo taban', quantity: 50, unit: 'çift', unitPrice: 4, gtip: '640620900000' },
  ],
};

test('İHRACAT UBL: profil, Gümrük alıcı, yabancı alıcı (EXPORT), kalem teslim bilgileri', () => {
  assert.deepEqual(invoiceProfile(doc), { profile: 'IHRACAT', typeCode: 'ISTISNA' });
  assert.deepEqual(invoiceProfile({ ...doc, kind: 'EARSIV' }), { profile: 'EARSIVFATURA', typeCode: 'ISTISNA' });
  const x = buildInvoiceUbl(doc);
  assert.match(x, /<cbc:ProfileID>IHRACAT<\/cbc:ProfileID>/);
  assert.match(x, /<cbc:InvoiceTypeCode>ISTISNA<\/cbc:InvoiceTypeCode>/);
  const acc = x.slice(x.indexOf('<cac:AccountingCustomerParty>'), x.indexOf('</cac:AccountingCustomerParty>'));
  assert.match(acc, /<cbc:ID schemeID="VKN">1460415308<\/cbc:ID>/);
  const buyer = x.slice(x.indexOf('<cac:BuyerCustomerParty>'), x.indexOf('</cac:BuyerCustomerParty>'));
  assert.match(buyer, /<cbc:ID schemeID="PARTYTYPE">EXPORT<\/cbc:ID>/);
  assert.match(buyer, /<cbc:IdentificationCode>DE<\/cbc:IdentificationCode>/);
  assert.match(buyer, /<cbc:CompanyID>DE 000 000 000<\/cbc:CompanyID>/);
  // Sıra: Accounting → Buyer → PaymentMeans/TaxTotal
  assert.ok(x.indexOf('<cac:AccountingCustomerParty>') < x.indexOf('<cac:BuyerCustomerParty>'));
  assert.ok(x.indexOf('</cac:BuyerCustomerParty>') < x.indexOf('<cac:PricingExchangeRate>'));
  // Her kalemde teslim: adres → Incoterms → Shipment (GoodsItem, ShipmentStage, TransportHandlingUnit)
  const lines = x.split('<cac:InvoiceLine>').slice(1);
  assert.equal(lines.length, 2);
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    const d = l.slice(l.indexOf('<cac:Delivery>'), l.indexOf('</cac:Delivery>'));
    assert.match(d, /<cac:DeliveryAddress>.*<cbc:IdentificationCode>DE<\/cbc:IdentificationCode>/);
    assert.match(d, /<cbc:ID schemeID="INCOTERMS">FOB<\/cbc:ID>/);
    assert.match(d, new RegExp(`<cbc:RequiredCustomsID>${doc.lines[i].gtip}</cbc:RequiredCustomsID>`));
    assert.match(d, /<cbc:TransportModeCode>3<\/cbc:TransportModeCode>/);
    assert.match(d, /<cac:ActualPackage><cbc:ID>1-12<\/cbc:ID><cbc:Quantity>12<\/cbc:Quantity><cbc:PackagingTypeCode>CT<\/cbc:PackagingTypeCode><\/cac:ActualPackage>/);
    assert.ok(d.indexOf('DeliveryTerms') < d.indexOf('<cac:Shipment>'));
    assert.ok(d.indexOf('<cac:GoodsItem>') < d.indexOf('<cac:ShipmentStage>') && d.indexOf('<cac:ShipmentStage>') < d.indexOf('<cac:TransportHandlingUnit>'));
    // Teslim, kalem tutarından sonra (UBL InvoiceLine sırası)
    assert.ok(l.indexOf('<cbc:LineExtensionAmount') < l.indexOf('<cac:Delivery>'));
  }
  // KDV %0 ve 301
  assert.match(x, /<cbc:TaxExemptionReasonCode>301<\/cbc:TaxExemptionReasonCode>/);
  assert.match(x, /<cbc:PayableAmount currencyID="EUR">700.00<\/cbc:PayableAmount>/);
  // Digital Planet'e UBL: imza yeri eklenir
  assert.match(buildInvoiceUbl(doc, { withExtensions: true }), /<ext:UBLExtensions><ext:UBLExtension><ext:ExtensionContent\/><\/ext:UBLExtension><\/ext:UBLExtensions><cbc:UBLVersionID>/);
  // Diğer senaryolarda BuyerCustomerParty ve kalem teslimi yok
  const temel = buildInvoiceUbl({ ...doc, scenario: 'TEMEL', buyer: null, exportInfo: null });
  assert.doesNotMatch(temel, /BuyerCustomerParty|INCOTERMS|ProfileID>IHRACAT/);
});

const inv = (over: Record<string, unknown> = {}, customer: Record<string, unknown> = {}) => ({
  id: 'i1', date: new Date(), isReturn: false, einvoiceScenario: 'IHRACAT', einvoiceType: 'ISTISNA', exemptionCode: '301', vatRate: 0,
  withholdingCode: null, withholdingRate: null,
  exportDeliveryTerms: 'FOB', exportTransportMode: '3', exportPackageType: 'CT', exportPackageCount: 12,
  items: [{ id: 'x', description: 'Kauçuk taban', productId: 'p1', gtip: '640620100000' }],
  customer: { id: 'c1', name: 'Deneme GmbH', taxId: null, taxOffice: null, address: 'Musterstr. 1', city: 'Berlin', district: null, country: 'Almanya', isForeign: true, ...customer },
  company: { taxId: '1234567890', address: 'Deneme Sk. 1', taxOffice: 'Merter', city: 'İstanbul', district: 'Güngören' },
  ...over,
}) as any;

test('İHRACAT eksikleri: yurt dışı müşteri, 12 haneli GTİP, teslim / taşıma / kap; e-Arşiv olamaz', () => {
  const keys = (x: any, kind?: any) => missingFields(x, null, kind).map(m => m.key);
  assert.deepEqual(keys(inv(), 'EFATURA'), []);
  assert.ok(keys(inv({}, { isForeign: false, taxId: '1234567891', taxOffice: 'X', district: 'Y' })).includes('invoice.einvoiceScenario'));
  assert.ok(keys(inv(), 'EARSIV').includes('invoice.einvoiceScenario'));
  assert.deepEqual(keys(inv({ items: [{ id: 'x', description: 'Taban', productId: 'p1', gtip: '6406' }] })), ['items.gtip']);
  assert.deepEqual(keys(inv({ exportDeliveryTerms: null, exportTransportMode: null, exportPackageType: null, exportPackageCount: null })),
    ['invoice.exportDeliveryTerms', 'invoice.exportTransportMode', 'invoice.exportPackageType', 'invoice.exportPackageCount']);
});
