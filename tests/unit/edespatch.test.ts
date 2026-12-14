// e-İrsaliye: UBL DespatchAdvice üretimi, durum kodu eşlemesi, gelen irsaliye ve mükellef ayrıştırma. Çalıştırma: npm run test:unit
import { test } from 'node:test';
import assert from 'node:assert/strict';

process.env.EINVOICE_SECRET_KEY = 'unit-test-key';
import { buildDespatchUbl, type DespatchInput } from '../../lib/einvoice/despatch-doc';
import { mapDespatchStatus, redirectTarget, parseCustomerCheck, parseDespatchState, parseIncomingDespatches, soapEnvelope } from '../../lib/einvoice/digitalplanet';
import { suggestPostalCode, isPostalCode } from '../../lib/einvoice/postal';
import { despatchServiceUrl, DESPATCH_URL_LIVE, DESPATCH_URL_TEST } from '../../lib/einvoice/settings';

// Tümü uydurma: VKN/TCKN'ler algoritmaya uygun deneme değerleri
const base: DespatchInput = {
  documentNo: 'IRS2026000000001',
  uuid: '11111111-2222-4333-8444-555555555555',
  issuedAt: new Date('2026-12-13T07:30:00Z'),
  despatchAt: new Date('2026-12-13T08:00:00Z'),
  sender: { taxId: '1234567890', name: 'Deneme Taban A.Ş.', taxOffice: 'Merter', address: 'Deneme Sk. No:1', city: 'İstanbul', district: 'Güngören' },
  receiver: { taxId: '12345678950', name: 'Ali Veli Yılmaz', address: 'Örnek Cad. 5 <Blok A> & B', city: 'İzmir', district: 'Bornova', postalCode: '35040' },
  plate: '34ABC123',
  driver: { name: 'MEHMET ŞOFÖR', tckn: '10000000146' },
  lines: [
    { name: 'Taban 4012 · Siyah', code: 'T-4012', quantity: 120, unit: 'çift', note: 'Numaralar: 40×60, 41×60' },
    { name: 'Koli', quantity: 2.5, unit: 'kg' },
  ],
  notes: ['Sevk fişi SF-0007'],
};

test('UBL: başlık alanları, sıra ve fiyatsız kalemler', () => {
  const x = buildDespatchUbl(base);
  assert.ok(x.startsWith('<?xml version="1.0" encoding="UTF-8"?><DespatchAdvice xmlns="urn:oasis:names:specification:ubl:schema:xsd:DespatchAdvice-2"'));
  for (const s of ['<cbc:UBLVersionID>2.1</cbc:UBLVersionID>', '<cbc:CustomizationID>TR1.2.1</cbc:CustomizationID>', '<cbc:ProfileID>TEMELIRSALIYE</cbc:ProfileID>',
    '<cbc:ID>IRS2026000000001</cbc:ID>', '<cbc:CopyIndicator>false</cbc:CopyIndicator>', '<cbc:UUID>11111111-2222-4333-8444-555555555555</cbc:UUID>',
    '<cbc:IssueDate>2026-12-13</cbc:IssueDate>', '<cbc:IssueTime>10:30:00</cbc:IssueTime>', '<cbc:DespatchAdviceTypeCode>SEVK</cbc:DespatchAdviceTypeCode>',
    '<cbc:LineCountNumeric>2</cbc:LineCountNumeric>', '<cbc:ActualDespatchDate>2026-12-13</cbc:ActualDespatchDate>', '<cbc:ActualDespatchTime>11:00:00</cbc:ActualDespatchTime>']) {
    assert.ok(x.includes(s), s);
  }
  // Eleman sırası (şema): Signature → Supplier → Customer → Shipment → DespatchLine
  const at = (s: string) => x.indexOf(s);
  assert.ok(at('<cbc:UBLVersionID>') < at('<cbc:ID>IRS') && at('<cbc:ID>IRS') < at('<cbc:UUID>'));
  assert.ok(at('<cac:Signature>') < at('<cac:DespatchSupplierParty>'));
  assert.ok(at('<cac:DespatchSupplierParty>') < at('<cac:DeliveryCustomerParty>'));
  assert.ok(at('<cac:DeliveryCustomerParty>') < at('<cac:Shipment>'));
  assert.ok(at('<cac:Shipment>') < at('<cac:DespatchLine>'));
  assert.ok(at('<cac:TransportMeans>') < at('<cac:DriverPerson>'));
  // Fiyat ve tutar yok
  assert.ok(!/Price|Amount|LineExtension/.test(x));
});

test('UBL: taraflar, şoför, plaka, birim kodları ve kaçış karakterleri', () => {
  const x = buildDespatchUbl(base);
  assert.ok(x.includes('<cbc:ID schemeID="VKN">1234567890</cbc:ID>'));
  assert.ok(x.includes('<cbc:ID schemeID="TCKN">12345678950</cbc:ID>'));
  // TCKN'li alıcıda kişi adı
  assert.ok(x.includes('<cac:Person><cbc:FirstName>Ali Veli</cbc:FirstName><cbc:FamilyName>Yılmaz</cbc:FamilyName></cac:Person>'));
  assert.ok(x.includes('<cbc:LicensePlateID schemeID="PLAKA">34ABC123</cbc:LicensePlateID>'));
  assert.ok(x.includes('<cbc:FirstName>MEHMET</cbc:FirstName><cbc:FamilyName>ŞOFÖR</cbc:FamilyName><cbc:Title>Şoför</cbc:Title><cbc:NationalityID>10000000146</cbc:NationalityID>'));
  assert.ok(x.includes('<cbc:DeliveredQuantity unitCode="PR">120</cbc:DeliveredQuantity>'));
  assert.ok(x.includes('<cbc:DeliveredQuantity unitCode="KGM">2.5</cbc:DeliveredQuantity>'));
  assert.ok(x.includes('<cac:SellersItemIdentification><cbc:ID>T-4012</cbc:ID></cac:SellersItemIdentification>'));
  assert.ok(x.includes('<cbc:Note>Numaralar: 40×60, 41×60</cbc:Note>'));
  assert.ok(x.includes('Örnek Cad. 5 &lt;Blok A&gt; &amp; B'));
  assert.ok(!x.includes('<Blok A>'));
  // Vergi dairesi yoksa PartyTaxScheme yazılmaz; dorse yoksa TransportHandlingUnit yok
  assert.equal(x.match(/<cac:PartyTaxScheme>/g)?.length, 1);
  assert.ok(!x.includes('TransportHandlingUnit'));
  assert.ok(buildDespatchUbl({ ...base, trailerPlate: '34DRS99' }).includes('<cbc:ID schemeID="DORSEPLAKA">34DRS99</cbc:ID>'));
});

test('durum kodu eşlemesi (Ek-1)', () => {
  assert.equal(mapDespatchStatus('1', 'GÖNDERİLİYOR'), 'SENT');
  assert.equal(mapDespatchStatus('54', 'İrsaliye Durum Kodu: 54 İrsaliye Durum Açıklama : FATURA ALICIYA ULAŞTI - İrsaliye Maliye Durum Açıklama : 1300- BASARIYLA TAMAMLANDI'), 'SENT');
  assert.equal(mapDespatchStatus('42', 'REDDEDILDI'), 'REJECTED');
  assert.equal(mapDespatchStatus('9101', 'ONAYLANDI'), 'ACCEPTED');
  assert.equal(mapDespatchStatus('1160', 'XML SEMA KONTROLUNDEN GECEMEDI'), 'ERROR');
  assert.equal(mapDespatchStatus('20', 'KURAL ONAYI BAŞARISIZ'), 'ERROR');
  assert.equal(mapDespatchStatus('17', 'XML ONAYLANDI'), 'SENT');
  assert.equal(mapDespatchStatus('29', 'IRSALIYE MEVCUT'), 'SENT');
  assert.equal(mapDespatchStatus(null, 'Durum: 1150- SCHEMATRON KONTROL SONUCU HATALI'), 'ERROR');
  // Tarih ya da sayı içeren açıklama yanlışlıkla hata sayılmaz
  assert.equal(mapDespatchStatus('24', 'SİSTEME KAYDEDİLDİ 2026-12-13'), 'SENT');
  assert.equal(mapDespatchStatus(null, ''), null);
  const s = parseDespatchState('<CheckDespatchStateResult><ServiceResult>Successful</ServiceResult><UUID>x</UUID><StatusDescription>REDDEDILDI</StatusDescription><StatusCode>42</StatusCode></CheckDespatchStateResult>');
  assert.deepEqual(s, { status: 'REJECTED', code: '42', message: 'REDDEDILDI' });
});

test('gelen irsaliye listesi: alanlar, giden olanlar atlanır, base64 içerik okunmaz', () => {
  const row = (uuid: string, no: string, dir: string) => `<DespatchInfoResult><ServiceResult>Successful</ServiceResult><UUID>${uuid}</UUID><DespatchId>${no}</DespatchId><StatusCode>24</StatusCode>`
    + `<Despatchadvicetypecode>SEVK</Despatchadvicetypecode><Sendertaxid>3333333330</Sendertaxid><Profileid>TEMELIRSALIYE</Profileid><Issuedate>2026-12-10T00:00:00</Issuedate>`
    + `<Partyname>Deneme Hammadde A.Ş.</Partyname><TotalAmount>2909.00</TotalAmount><DocumentCurreny>TRY</DocumentCurreny><ReturnValue>${'A'.repeat(300)}</ReturnValue><Direction>${dir}</Direction></DespatchInfoResult>`;
  const xml = `<GetAvailableDespatchesByDateResult><ServiceResult>Successful</ServiceResult><Despatches>${row('AAAA-1', 'DNI2026000000001', 'Incoming')}${row('BBBB-2', 'IRS2026000000009', 'Outgoing')}</Despatches></GetAvailableDespatchesByDateResult>`;
  const r = parseIncomingDespatches(xml);
  assert.equal(r.length, 1);
  assert.deepEqual(r[0], {
    uuid: 'aaaa-1', documentNo: 'DNI2026000000001', issueDate: new Date('2026-12-10T00:00:00Z'), senderTaxId: '3333333330',
    senderName: 'Deneme Hammadde A.Ş.', currency: 'TRY', total: 2909, profile: 'TEMELIRSALIYE', typeCode: 'SEVK',
  });
});

test('e-İrsaliye mükellef sorgusu: EDespatchCustomerResult, pk etiketi tercih edilir', () => {
  const xml = '<CheckCustomerTaxIdResult><ServiceResult>Successful</ServiceResult><CustomerInfoList>'
    + '<EDespatchCustomerResult><Alias>urn:mail:defaultgb@deneme.test</Alias><Name>DENEME A.Ş.</Name><IsExist>true</IsExist></EDespatchCustomerResult>'
    + '<EDespatchCustomerResult><Alias>urn:mail:defaultpk@deneme.test</Alias><Name>DENEME A.Ş.</Name><IsExist>true</IsExist></EDespatchCustomerResult>'
    + '</CustomerInfoList></CheckCustomerTaxIdResult>';
  assert.deepEqual(parseCustomerCheck(xml, 'EDespatchCustomerResult'), { isUser: true, alias: 'urn:mail:defaultpk@deneme.test', title: 'DENEME A.Ş.' });
  assert.equal(parseCustomerCheck('<CheckCustomerTaxIdResult><ServiceResult>Successful</ServiceResult><CustomerInfoList/></CheckCustomerTaxIdResult>', 'EDespatchCustomerResult').isUser, false);
});

test('servis adresi test modundan gelir; SOAP gövdesinde irsaliye parametre adları', () => {
  assert.equal(despatchServiceUrl({ testMode: true }), DESPATCH_URL_TEST);
  assert.equal(despatchServiceUrl({ testMode: false }), DESPATCH_URL_LIVE);
  assert.equal(despatchServiceUrl(null), DESPATCH_URL_LIVE);
  const env = soapEnvelope('SendDespatchData', { Ticket: 't', FileType: 'UBL', despatchRawData: 'QUJD', CorporateCode: 'X', MapCode: '', ReceiverPostboxName: '' });
  assert.ok(env.includes('<SendDespatchData xmlns="http://tempuri.org/"><Ticket>t</Ticket><FileType>UBL</FileType><despatchRawData>QUJD</despatchRawData>'));
});

test('yönlendirme: yol düşerse servis dosyası hedef köke eklenir; https dışı reddedilir', () => {
  const from = 'https://www.n11faturam.com/n11netdespatchintegrationwithoutmtomtest/IntegrationService.asmx';
  assert.equal(redirectTarget(from, 'https://n11netdespatchintegrationwithoutmtomtest.digitalplanet.com.tr'),
    'https://n11netdespatchintegrationwithoutmtomtest.digitalplanet.com.tr/IntegrationService.asmx');
  assert.equal(redirectTarget(from, 'https://x.digitalplanet.com.tr/IntegrationService.asmx'), 'https://x.digitalplanet.com.tr/IntegrationService.asmx');
  assert.throws(() => redirectTarget(from, 'http://x.example/IntegrationService.asmx'));
});

test('UBL: teslimat adresinde posta kodu (GİB şematronu), il adından sonra', () => {
  const x = buildDespatchUbl(base);
  const delivery = x.slice(x.indexOf('<cac:DeliveryAddress>'), x.indexOf('</cac:DeliveryAddress>'));
  assert.ok(delivery.includes('<cbc:CityName>İzmir</cbc:CityName><cbc:PostalZone>35040</cbc:PostalZone><cac:Country>'));
  // Gönderici posta kodu girilmemişse yazılmaz
  const supplier = x.slice(x.indexOf('<cac:DespatchSupplierParty>'), x.indexOf('</cac:DespatchSupplierParty>'));
  assert.ok(!supplier.includes('PostalZone'));
  const y = buildDespatchUbl({ ...base, sender: { ...base.sender, postalCode: '34160' } });
  assert.ok(y.slice(y.indexOf('<cac:DespatchSupplierParty>'), y.indexOf('</cac:DespatchSupplierParty>')).includes('<cbc:PostalZone>34160</cbc:PostalZone>'));
});

test('posta kodu önerisi ve doğrulama', () => {
  assert.equal(suggestPostalCode('İstanbul'), '34000');
  assert.equal(suggestPostalCode('ISTANBUL'), '34000');
  assert.equal(suggestPostalCode('izmir'), '35000');
  assert.equal(suggestPostalCode('Şanlıurfa'), '63000');
  assert.equal(suggestPostalCode('Düzce'), '81000');
  assert.equal(suggestPostalCode('Bilinmeyen'), '');
  assert.equal(suggestPostalCode(null), '');
  assert.ok(isPostalCode('34000') && isPostalCode('81950'));
  assert.ok(!isPostalCode('3400') && !isPostalCode('00100') && !isPostalCode('99000') && !isPostalCode('34a00'));
});

test('UBL: taşıyıcı firma (CarrierParty) teslimat adresinden sonra, fatura bilgisi belge referansı olarak', () => {
  const x = buildDespatchUbl({
    ...base,
    carrier: { taxId: '9876543210', name: 'Deneme Lojistik Ltd.', city: 'İstanbul', district: 'Bağcılar' },
    invoiceRef: { no: 'FTR2026000000012', date: new Date('2026-12-12T21:30:00Z') },
  });
  const at = (s: string) => x.indexOf(s);
  assert.ok(x.includes('<cac:CarrierParty><cac:PartyIdentification><cbc:ID schemeID="VKN">9876543210</cbc:ID></cac:PartyIdentification><cac:PartyName><cbc:Name>Deneme Lojistik Ltd.</cbc:Name></cac:PartyName><cac:PostalAddress><cbc:CitySubdivisionName>Bağcılar</cbc:CitySubdivisionName><cbc:CityName>İstanbul</cbc:CityName><cac:Country><cbc:Name>Türkiye</cbc:Name></cac:Country></cac:PostalAddress></cac:CarrierParty>'));
  // Şema sırası: DeliveryAddress → CarrierParty → Despatch
  assert.ok(at('<cac:DeliveryAddress>') < at('<cac:CarrierParty>') && at('<cac:CarrierParty>') < at('<cac:Despatch>'));
  // Belge referansı: OrderReference'tan sonra, Signature'dan önce; tarih Türkiye günü
  assert.ok(x.includes('<cac:AdditionalDocumentReference><cbc:ID>FTR2026000000012</cbc:ID><cbc:IssueDate>2026-12-13</cbc:IssueDate><cbc:DocumentType>FATURA</cbc:DocumentType></cac:AdditionalDocumentReference>'));
  assert.ok(at('<cac:AdditionalDocumentReference>') < at('<cac:Signature>'));
  // TCKN'li taşıyıcı
  assert.ok(buildDespatchUbl({ ...base, carrier: { taxId: '10000000146', name: 'Ali Nakliye', city: 'Ankara', district: 'Çankaya' } }).includes('<cbc:ID schemeID="TCKN">10000000146</cbc:ID></cac:PartyIdentification><cac:PartyName><cbc:Name>Ali Nakliye'));
  // Verilmezse yazılmaz
  const y = buildDespatchUbl(base);
  assert.ok(!y.includes('CarrierParty') && !y.includes('AdditionalDocumentReference'));
});
