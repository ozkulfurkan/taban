// e-Belge XML üreticisi ve numaralama. Çalıştırma: npm run test:unit
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildInvoiceXml, computeTotals, splitPersonName, unitCode, type DocInput } from '../../lib/einvoice/invoice-doc';
import { formatDocNo } from '../../lib/einvoice/numbering';
import { invoiceTotals } from '../../lib/money';
import { mapStatus, largestBase64, checkServiceResult, parseCustomerCheck, parseArchiveState, returnValue } from '../../lib/einvoice/digitalplanet';

// Sahte firma ve müşteri (gerçek kişi/kurum değildir)
const base: DocInput = {
  documentNo: 'ARS2026000000001',
  uuid: '0f0e0d0c-1111-4222-8333-444455556666',
  kind: 'EARSIV',
  isReturn: false,
  issuedAt: new Date('2026-12-10T08:30:00.000Z'),
  currency: 'TRY',
  vatRate: 20,
  sender: { taxId: '1234567890', name: 'Deneme Taban A.Ş.', taxOffice: 'Merter', address: 'Deneme Sk. 1', city: 'İstanbul', district: 'Güngören' },
  receiver: { taxId: '1234567891', name: 'Örnek Ayakkabı Ltd.', taxOffice: 'Bayrampaşa', address: 'Örnek Cd. 5', city: 'İstanbul', district: 'Bayrampaşa' },
  lines: [
    { name: 'Kauçuk taban', code: 'TB-01', quantity: 120, unit: 'çift', unitPrice: 33.33, discount: 5 },
    { name: 'Termo taban', quantity: 7, unit: 'adet', unitPrice: 10.1 },
  ],
};

const tag = (xml: string, t: string) => Array.from(xml.matchAll(new RegExp(`<${t}>([^<]*)</${t}>`, 'g'))).map(m => m[1]);

test('toplamlar faturadaki hesapla birebir aynı (lib/money invoiceTotals)', () => {
  const t = computeTotals(base.lines, base.vatRate);
  const ref = invoiceTotals(base.lines, base.vatRate);
  assert.equal(t.subtotal, ref.subtotal);
  assert.equal(t.vat, ref.vatAmount);
  assert.equal(t.total, ref.total);
  // Kalem KDV'lerinin toplamı belge KDV'sine eşit (kuruş farkı son kaleme)
  assert.equal(Math.round(t.lineVats.reduce((s, v) => s + v, 0) * 100), Math.round(t.vat * 100));
});

test('XML: senaryo, tip, numara, UUID, kalemler, iskonto, KDV, ödenecek tutar', () => {
  const xml = buildInvoiceXml(base);
  const ref = invoiceTotals(base.lines, 20);
  assert.match(xml, /^<\?xml version="1.0" encoding="UTF-8"\?><Invoices><Version>2.1<\/Version><Invoice><ReceipentInfo>/);
  assert.deepEqual(tag(xml, 'Scenario'), ['EARSIVFATURA']);
  assert.deepEqual(tag(xml, 'InvoiceTypeCode'), ['SATIS']);
  assert.deepEqual(tag(xml, 'InvoiceID'), ['ARS2026000000001']);
  assert.deepEqual(tag(xml, 'UUID'), ['0F0E0D0C-1111-4222-8333-444455556666']);
  assert.deepEqual(tag(xml, 'IssueDate'), ['2026-12-10']);
  assert.deepEqual(tag(xml, 'IssueTime'), ['11:30:00']); // TR saati
  assert.deepEqual(tag(xml, 'SendingType'), ['ELEKTRONIK']);
  assert.deepEqual(tag(xml, 'LineCount'), ['2']);
  assert.deepEqual(tag(xml, 'UnitCode'), ['PR', 'C62']);
  assert.ok(xml.includes('<Name>TB-01 Kauçuk taban</Name>'));
  assert.ok(xml.includes('<MultiplierFactorNumeric>0.05</MultiplierFactorNumeric>'));
  assert.ok(xml.includes('<TaxTypeCode>0015</TaxTypeCode>'));
  assert.ok(xml.includes(`<PayableAmount><Currency>TRY</Currency><Amount>${ref.total.toFixed(2)}</Amount></PayableAmount>`));
  assert.ok(xml.includes(`<TaxExclusiveAmount><Currency>TRY</Currency><Amount>${ref.subtotal.toFixed(2)}</Amount></TaxExclusiveAmount>`));
  // e-Arşiv'de posta kutusu etiketi yazılmaz; VKN alıcıda kişi adı yok
  assert.ok(!xml.includes('<Alias>'));
  assert.ok(!xml.includes('<Person>'));
  assert.ok(!xml.includes('<ExchangeRate>'));
});

test('XML: özel karakterler kaçırılır', () => {
  const xml = buildInvoiceXml({ ...base, receiver: { ...base.receiver, name: 'A & B <Ltd>' }, notes: ['"Not" & açıklama'] });
  assert.ok(xml.includes('<PartyName>A &amp; B &lt;Ltd&gt;</PartyName>'));
  assert.ok(xml.includes('<Note>&quot;Not&quot; &amp; açıklama</Note>'));
});

test('e-Fatura: TEMELFATURA ve alıcı etiketi; USD faturada kur', () => {
  const xml = buildInvoiceXml({ ...base, kind: 'EFATURA', documentNo: 'FTR2026000000001', alias: 'urn:mail:defaultpk@ornek.test', currency: 'USD', exchangeRate: 42.1234 });
  assert.deepEqual(tag(xml, 'Scenario'), ['TEMELFATURA']);
  assert.deepEqual(tag(xml, 'Alias'), ['urn:mail:defaultpk@ornek.test']);
  assert.ok(!xml.includes('<SendingType>'));
  assert.ok(xml.includes('<Value>USD</Value>'));
  assert.ok(xml.includes('<ExchangeRate><Type>TaxExchangeRate</Type><SourceCurrencyCode>USD</SourceCurrencyCode><TargetCurrencyCode>TRY</TargetCurrencyCode><CalculationRate>42.1234</CalculationRate>'));
  assert.ok(xml.includes('<PayableAmount><Currency>USD</Currency>'));
});

test('TCKN alıcı: kişi adı/soyadı ayrılır, kimlik türü TCKN', () => {
  const xml = buildInvoiceXml({ ...base, receiver: { ...base.receiver, taxId: '10000000146', name: 'Ali Veli Deneme' } });
  assert.ok(xml.includes('<Identification><Attribute>TCKN</Attribute><Value>10000000146</Value></Identification>'));
  assert.ok(xml.includes('<Person><FirstName>Ali Veli</FirstName><FamilyName>Deneme</FamilyName></Person>'));
  // TCKN alıcıda PartyName yazılmaz (yazılırsa entegratör Person'ı düşürüyor → GİB şematron hatası)
  const rec = xml.match(/<ReceipentInfo>[\s\S]*?<\/ReceipentInfo>/)![0];
  assert.ok(!rec.includes('<PartyName>'));
  assert.ok(rec.includes('</Identifications><Person>'));
  assert.deepEqual(splitPersonName('Tek'), { first: 'Tek', family: 'Tek' });
});

test('TCKN gönderici (şahıs firması): PartyName yok, Person var; VKN tarafta PartyName kalır', () => {
  const xml = buildInvoiceXml({ ...base, sender: { ...base.sender, taxId: '10000000146', name: 'Ayşe Yılmaz' } });
  const snd = xml.match(/<SenderInfo>[\s\S]*?<\/SenderInfo>/)![0];
  assert.ok(!snd.includes('<PartyName>'));
  assert.ok(snd.includes('<Person><FirstName>Ayşe</FirstName><FamilyName>Yılmaz</FamilyName></Person>'));
  const rec = xml.match(/<ReceipentInfo>[\s\S]*?<\/ReceipentInfo>/)![0];
  assert.ok(rec.includes('<PartyName>Örnek Ayakkabı Ltd.</PartyName>'));
});

test('iade: IADE tipi ve iade edilen belge referansı', () => {
  const xml = buildInvoiceXml({ ...base, isReturn: true, ref: { documentNo: 'ARS2026000000005', date: new Date('2026-12-01T12:00:00Z') } });
  assert.deepEqual(tag(xml, 'InvoiceTypeCode'), ['IADE']);
  assert.ok(xml.includes('<DocumentReference><Type>BillingReference</Type><ID>ARS2026000000005</ID><IssueDate>2026-12-01</IssueDate>'));
});

test('birim kodları ve numara biçimi', () => {
  assert.equal(unitCode('Çift'), 'PR');
  assert.equal(unitCode('kg'), 'KGM');
  assert.equal(unitCode('m²'), 'MTK');
  assert.equal(unitCode('paket'), 'PA');
  assert.equal(unitCode('bilinmeyen'), 'C62');
  assert.equal(unitCode(null), 'C62');
  assert.equal(formatDocNo('ars', 2026, 12), 'ARS2026000000012');
  assert.equal(formatDocNo('FTR', 2027, 1).length, 16);
});

test('Digital Planet yardımcıları: durum eşleme ve PDF base64', () => {
  assert.equal(mapStatus('Alıcı tarafından KABUL edildi'), 'ACCEPTED');
  assert.equal(mapStatus('Fatura reddedildi'), 'REJECTED');
  assert.equal(mapStatus('İptal edildi'), 'CANCELLED');
  assert.equal(mapStatus('İşleniyor'), 'SENT');
  assert.equal(mapStatus('Kredi kartı bilgisi işlendi'), 'SENT');
  assert.equal(mapStatus('RED'), 'REJECTED');
  assert.equal(mapStatus('GÖNDERİM ONAYI BEKLENİYOR'), 'SENT');
  assert.equal(mapStatus(''), null);
  const b64 = Buffer.from('%PDF-1.4 ' + 'x'.repeat(300)).toString('base64');
  assert.equal(largestBase64(`<a>kisa</a><ReturnValue>${b64}</ReturnValue>`), b64);
});

// Yanıt biçimleri n11faturam WSDL'indeki tiplerle aynı (EInvoiceCustomerListResult, EArchiveInvoiceStateResult, InvoiceInfoResult)
const env = (body: string) => `<?xml version="1.0"?><soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/"><soap:Body>${body}</soap:Body></soap:Envelope>`;

test('ServiceResult: dış zarf başarılı, belge düzeyinde Error → hata', () => {
  assert.doesNotThrow(() => checkServiceResult(env('<R><ServiceResult>Successful</ServiceResult></R>')));
  assert.throws(
    () => checkServiceResult(env('<R><Invoices><InvoiceStateResult><ServiceResult>Error</ServiceResult><ServiceResultDescription>Alıcı etiketi geçersiz</ServiceResultDescription></InvoiceStateResult></Invoices><ServiceResult>Successful</ServiceResult></R>')),
    /Alıcı etiketi geçersiz/,
  );
});

test('mükellef sorgusu: PK etiketi tercih edilir; boş liste mükellef değil', () => {
  const r = parseCustomerCheck(env(`<CheckCustomerTaxIdResponse><CheckCustomerTaxIdResult><ServiceResult>Successful</ServiceResult><CustomerInfoList>
    <EInvoiceCustomerResult><TaxIdOrPersonalId>2222222220</TaxIdOrPersonalId><Alias>urn:mail:defaultgb@ornek.test</Alias><Name>Örnek Ltd</Name><IsExist>true</IsExist></EInvoiceCustomerResult>
    <EInvoiceCustomerResult><TaxIdOrPersonalId>2222222220</TaxIdOrPersonalId><Alias>urn:mail:defaultpk@ornek.test</Alias><Name>Örnek Ltd</Name><IsExist>true</IsExist></EInvoiceCustomerResult>
  </CustomerInfoList></CheckCustomerTaxIdResult></CheckCustomerTaxIdResponse>`));
  assert.deepEqual(r, { isUser: true, alias: 'urn:mail:defaultpk@ornek.test', title: 'Örnek Ltd' });
  const none = parseCustomerCheck(env('<CheckCustomerTaxIdResponse><CheckCustomerTaxIdResult><ServiceResult>Successful</ServiceResult><CustomerInfoList /></CheckCustomerTaxIdResult></CheckCustomerTaxIdResponse>'));
  assert.equal(none.isUser, false);
});

test('e-Arşiv durumu: iptal bilgisi ve açıklama', () => {
  const sent = parseArchiveState(env('<X><InvoiceStatusCode>3</InvoiceStatusCode><InvoiceStatusDescription>Raporlandı</InvoiceStatusDescription><HasCancelInvoice>false</HasCancelInvoice></X>'));
  assert.deepEqual(sent, { status: 'SENT', code: '3', message: 'Raporlandı' });
  const canc = parseArchiveState(env('<X><InvoiceStatusCode>3</InvoiceStatusCode><InvoiceStatusDescription>Raporlandı</InvoiceStatusDescription><HasCancelInvoice>true</HasCancelInvoice><CancelStatusDescription>İptal edildi</CancelStatusDescription></X>'));
  assert.equal(canc.status, 'CANCELLED');
});

test('ReturnValue (base64) dosyaya çevrilir', () => {
  const ubl = '<Invoice>UBL</Invoice>';
  const b = returnValue(env(`<GetInvoiceXMLResult><ServiceResult>Successful</ServiceResult><ReturnValue>${Buffer.from(ubl).toString('base64')}</ReturnValue></GetInvoiceXMLResult>`), 'XML');
  assert.equal(b.toString(), ubl);
  assert.throws(() => returnValue(env('<R><ServiceResult>Successful</ServiceResult></R>'), 'XML'), /XML döndürmedi/);
});

test('tutar yazıyla: biçim ve uç durumlar', async () => {
  const { amountInWords, numberToTurkishWords } = await import('../../lib/einvoice/amount-words');
  assert.equal(amountInWords(484018.98, 'TRY'), 'YALNIZ DörtYüzSeksenDörtBinOnSekizTL,DoksanSekizKr.');
  assert.equal(amountInWords(0), 'YALNIZ SıfırTL.');
  assert.equal(amountInWords(1), 'YALNIZ BirTL.');
  assert.equal(amountInWords(100), 'YALNIZ YüzTL.');
  assert.equal(amountInWords(1000), 'YALNIZ BinTL.');
  assert.equal(amountInWords(1000000), 'YALNIZ BirMilyonTL.');
  assert.equal(amountInWords(2001100.05), 'YALNIZ İkiMilyonBinYüzTL,BeşKr.');
  assert.equal(amountInWords(10.1, 'USD'), 'YALNIZ OnUSD,OnCent.');
  assert.equal(numberToTurkishWords(111111), 'YüzOnBirBinYüzOnBir');
  assert.equal(numberToTurkishWords(1001001), 'BirMilyonBinBir');
});

test('XML: ilk not ödenecek tutarın yazısı (tevkifatta tevkifat sonrası)', async () => {
  const { amountInWords } = await import('../../lib/einvoice/amount-words');
  const t = computeTotals(base.lines, 20);
  const notes = tag(buildInvoiceXml({ ...base, notes: ['Banka: Deneme'] }), 'Note').filter((n) => n.startsWith('YALNIZ') || n === 'Banka: Deneme');
  assert.deepEqual(notes, [amountInWords(t.payable), 'Banka: Deneme']);
  const wx = buildInvoiceXml({ ...base, kind: 'EFATURA', type: 'TEVKIFAT', withholding: { code: '601', rate: 4 } } as any);
  const payable = wx.match(/<PayableAmount><Currency>TRY<\/Currency><Amount>([\d.]+)<\/Amount>/)![1];
  assert.ok(wx.includes(`<Note>${amountInWords(Number(payable))}</Note>`));
  assert.notEqual(Number(payable), t.total);
});

test('parseExchangeRate: PricingExchangeRate, önekli/öneksiz, yoksa null', async () => {
  const { parseExchangeRate } = await import('../../lib/einvoice/ubl-lines');
  assert.equal(parseExchangeRate('<Invoice><cac:PricingExchangeRate><cbc:SourceCurrencyCode>EUR</cbc:SourceCurrencyCode><cbc:CalculationRate>36.1234</cbc:CalculationRate></cac:PricingExchangeRate></Invoice>'), 36.1234);
  assert.equal(parseExchangeRate('<Invoice><TaxExchangeRate><CalculationRate>34,5</CalculationRate></TaxExchangeRate></Invoice>'), 34.5);
  assert.equal(parseExchangeRate('<Invoice><cbc:PayableAmount>10</cbc:PayableAmount></Invoice>'), null);
  assert.equal(parseExchangeRate('<Invoice><cac:PricingExchangeRate><cbc:CalculationRate>0</cbc:CalculationRate></cac:PricingExchangeRate></Invoice>'), null);
});

test('awaitingPortalSign: entegratörde taslak / imza-onay bekleyen durumlar', async () => {
  const { awaitingPortalSign } = await import('../../lib/einvoice/codes');
  for (const m of ['GÖNDERİM ONAYI BEKLENİYOR', '41 - GÖNDERİM ONAYI BEKLENİYOR', 'IMZA BEKLIYOR', 'İMZA BEKLİYOR (KULLANICI)', '37 - WAITINGFORSIGN', 'ONAY BEKLİYOR', 'Taslak']) {
    assert.equal(awaitingPortalSign(m), true, m);
  }
  for (const m of ['1300 - BAŞARIYLA TAMAMLANDI', 'Kabul edildi', 'ONAY SONUCU BEKLENIYOR 9100', 'GÖNDERİLİYOR', '', null]) {
    assert.equal(awaitingPortalSign(m), false, String(m));
  }
});
