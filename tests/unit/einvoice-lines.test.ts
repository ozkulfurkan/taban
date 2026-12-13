// Gelen e-fatura kalemleri: UBL XML okuma ve hammadde/ürün eşleştirme kuralları. Çalıştırma: npm run test:unit
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseInvoiceLines } from '../../lib/einvoice/ubl-lines';
import { itemKey, looksLikeService, nameScore, suggest, unitFactor, unitFromCode } from '../../lib/einvoice/item-match';
import { MockProvider, MOCK_INCOMING_UUIDS } from '../../lib/einvoice/mock';

const XML = `<?xml version="1.0"?><Invoice xmlns:cac="x" xmlns:cbc="y">
<cbc:ID>ABC2026000000001</cbc:ID>
<cac:InvoiceLine><cbc:ID>1</cbc:ID><cbc:InvoicedQuantity unitCode="KGM">250,5</cbc:InvoicedQuantity>
  <cbc:LineExtensionAmount currencyID="TRY">450.90</cbc:LineExtensionAmount>
  <cac:AllowanceCharge><cbc:ChargeIndicator>false</cbc:ChargeIndicator><cbc:Amount>50.10</cbc:Amount></cac:AllowanceCharge>
  <cac:TaxTotal><cbc:TaxAmount>90.18</cbc:TaxAmount><cac:TaxSubtotal><cbc:Percent>20</cbc:Percent></cac:TaxSubtotal></cac:TaxTotal>
  <cac:Item><cbc:Description>açıklama</cbc:Description><cbc:Name>EVA Granül &amp; Köpük</cbc:Name>
    <cac:SellersItemIdentification><cbc:ID>EVA-01</cbc:ID></cac:SellersItemIdentification>
    <cac:CommodityClassification><cbc:ItemClassificationCode>99</cbc:ItemClassificationCode></cac:CommodityClassification></cac:Item>
  <cac:Price><cbc:PriceAmount currencyID="TRY">2</cbc:PriceAmount></cac:Price></cac:InvoiceLine>
<InvoiceLine><ID>2</ID><InvoicedQuantity unitCode="C62">1</InvoicedQuantity><LineExtensionAmount>150</LineExtensionAmount>
  <Item><Name><![CDATA[Nakliye   bedeli]]></Name></Item><Price><PriceAmount>150</PriceAmount></Price></InvoiceLine>
</Invoice>`;

test('UBL kalemleri: önekli ve öneksiz, iskonto sonrası birim fiyat, KDV, satıcı kodu, CDATA ve varlık çözümü', () => {
  const l = parseInvoiceLines(XML);
  assert.equal(l.length, 2);
  assert.deepEqual(l[0], { i: 1, name: 'EVA Granül & Köpük', code: 'EVA-01', qty: 250.5, unitCode: 'KGM', unitPrice: 1.8, net: 450.9, vatRate: 20 });
  assert.deepEqual(l[1], { i: 2, name: 'Nakliye bedeli', code: null, qty: 1, unitCode: 'C62', unitPrice: 150, net: 150, vatRate: null });
  assert.deepEqual(parseInvoiceLines('<Invoice/>'), []);
});

test('sahte entegratör XML kalemleri faturanın KDV hariç tutarıyla tutarlı', async () => {
  const p = new MockProvider();
  const a = parseInvoiceLines((await p.incomingXml(MOCK_INCOMING_UUIDS[0])).toString());
  const b = parseInvoiceLines((await p.incomingXml(MOCK_INCOMING_UUIDS[1])).toString());
  assert.equal(a.reduce((s, x) => s + x.net, 0), 1000);
  assert.equal(b.reduce((s, x) => s + x.net, 0), 500);
  assert.equal(b[0].unitCode, 'TNE');
});

test('birim kodu ve birimler arası çarpan', () => {
  assert.equal(unitFromCode('KGM'), 'kg');
  assert.equal(unitFromCode('tne'), 'ton');
  assert.equal(unitFromCode('ZZZ'), null);
  assert.equal(unitFactor('ton', 'kg'), 1000);
  assert.equal(unitFactor('gr', 'kg'), 0.001);
  assert.equal(unitFactor('cm', 'metre'), 0.01);
  assert.equal(unitFactor('kg', 'kg'), 1);
  assert.equal(unitFactor('adet', 'kg'), null);
  assert.equal(unitFactor(null, 'kg'), null);
});

test('hafıza anahtarı: kod öncelikli, ad normalize', () => {
  assert.equal(itemKey({ code: ' EVA-01 ', name: 'x' }), 'kod:eva-01');
  assert.equal(itemKey({ code: null, name: 'PU  Granül-SİYAH' }), 'ad:pu granül siyah');
});

test('öneri: hafıza > hizmet > ad benzerliği > yeni', () => {
  const [eva, nak] = parseInvoiceLines(XML);
  const materials = [{ id: 'm1', name: 'EVA Granül Köpük', unit: 'kg' }, { id: 'm2', name: 'Boya', unit: 'lt' }];
  const products = [{ id: 'p1', name: 'Taban 40', unit: 'çift' }];
  assert.deepEqual(suggest(eva, [], materials, products), { action: 'material', materialId: 'm1', factor: 1, source: 'name' });
  assert.deepEqual(suggest(nak, [], materials, products), { action: 'skip', factor: 1, source: 'service' });
  // Hafıza: kalem ürün olarak işaretlenmiş
  assert.deepEqual(suggest(eva, [{ itemKey: 'kod:eva-01', materialId: null, productId: 'p1', skip: false, factor: 2 }], materials, products),
    { action: 'product', productId: 'p1', factor: 2, source: 'memory' });
  // Hafızadaki hammadde silinmişse ada göre devam
  assert.equal(suggest(eva, [{ itemKey: 'kod:eva-01', materialId: 'yok', productId: null, skip: false, factor: 1 }], materials, products).source, 'name');
  // Ton faturası kg hammaddeye: çarpan 1000
  const ton = { ...eva, unitCode: 'TNE' };
  assert.equal(suggest(ton, [], materials, products).factor, 1000);
  assert.equal(suggest({ ...eva, name: 'Tamamen farklı', code: null }, [], materials, products).action, 'new');
  assert.ok(looksLikeService('Kargo ücreti'));
  assert.ok(nameScore('PU Granül', 'pu granül siyah') >= 0.8);
});
