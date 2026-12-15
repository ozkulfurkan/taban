// Uyumsoft bağdaştırıcısı ve UBL-TR fatura üreticisi. Çalıştırma: npm run test:unit
// Dış servise istek gitmez: fetch taklit edilir. Yanıt örnekleri Uyumsoft test ortamının gerçek yanıt biçimindedir.
import { test } from 'node:test';
process.env.EINVOICE_SECRET_KEY ??= 'unit-test-key';
import assert from 'node:assert/strict';
import { buildInvoiceUbl, invoiceUblContent } from '../../lib/einvoice/invoice-ubl';
import { computeTotals, type DocInput } from '../../lib/einvoice/invoice-doc';
import { UyumsoftProvider, uyumEnvelope, mapInvoiceStatus, mapDespatchStatusEnum, embedUbl, attrs, listValues, parseInboxInvoice, parseInboxDespatch, despatchLines } from '../../lib/einvoice/uyumsoft';
import { EInvoiceError } from '../../lib/einvoice/provider';
import { credentials, parseInput, toView, UYUMSOFT_INVOICE_URL, UYUMSOFT_INVOICE_URL_TEST, UYUMSOFT_DESPATCH_URL_TEST, N11FATURAM_URL } from '../../lib/einvoice/settings';
import { encryptSecret } from '../../lib/einvoice/secret';

// Sahte firma ve müşteri (gerçek kişi/kurum değildir)
const base: DocInput = {
  documentNo: 'FTR2026000000007',
  uuid: '0f0e0d0c-1111-4222-8333-444455556666',
  kind: 'EFATURA',
  isReturn: false,
  issuedAt: new Date('2026-12-10T08:30:00.000Z'),
  currency: 'TRY',
  vatRate: 20,
  sender: { taxId: '1234567890', name: 'Deneme Taban A.Ş.', taxOffice: 'Merter', address: 'Deneme Sk. 1', city: 'İstanbul', district: 'Güngören' },
  receiver: { taxId: '1234567891', name: 'Örnek & Ayakkabı <Ltd>', taxOffice: 'Bayrampaşa', address: 'Örnek Cd. 5', city: 'İstanbul', district: 'Bayrampaşa' },
  lines: [
    { name: 'Kauçuk taban', code: 'TB-01', quantity: 120, unit: 'çift', unitPrice: 33.33, discount: 5 },
    { name: 'Termo taban', quantity: 7, unit: 'adet', unitPrice: 10.1 },
  ],
};
const at = (x: string, s: string) => x.indexOf(s);

test('UBL: başlık, sıra, profil ve tutarlar computeTotals ile aynı', () => {
  const x = buildInvoiceUbl(base);
  const t = computeTotals(base.lines, 20);
  assert.ok(x.startsWith('<?xml version="1.0" encoding="UTF-8"?><Invoice xmlns="urn:oasis:names:specification:ubl:schema:xsd:Invoice-2"'));
  for (const s of ['<cbc:UBLVersionID>2.1</cbc:UBLVersionID>', '<cbc:CustomizationID>TR1.2</cbc:CustomizationID>', '<cbc:ProfileID>TEMELFATURA</cbc:ProfileID>',
    '<cbc:ID>FTR2026000000007</cbc:ID>', '<cbc:UUID>0F0E0D0C-1111-4222-8333-444455556666</cbc:UUID>', '<cbc:IssueDate>2026-12-10</cbc:IssueDate>',
    '<cbc:IssueTime>11:30:00</cbc:IssueTime>', '<cbc:InvoiceTypeCode>SATIS</cbc:InvoiceTypeCode>', '<cbc:LineCountNumeric>2</cbc:LineCountNumeric>',
    `<cbc:PayableAmount currencyID="TRY">${t.total.toFixed(2)}</cbc:PayableAmount>`, `<cbc:TaxAmount currencyID="TRY">${t.vat.toFixed(2)}</cbc:TaxAmount>`,
    '<cbc:TaxTypeCode>0015</cbc:TaxTypeCode>', '<cbc:InvoicedQuantity unitCode="PR">120</cbc:InvoicedQuantity>']) {
    assert.ok(x.includes(s), s);
  }
  // Şema sırası: ID → UUID → Signature → Supplier → Customer → TaxTotal → LegalMonetaryTotal → InvoiceLine
  assert.ok(at(x, '<cbc:ID>FTR') < at(x, '<cbc:UUID>'));
  assert.ok(at(x, '<cac:Signature>') < at(x, '<cac:AccountingSupplierParty>'));
  assert.ok(at(x, '<cac:AccountingSupplierParty>') < at(x, '<cac:AccountingCustomerParty>'));
  assert.ok(at(x, '<cac:AccountingCustomerParty>') < at(x, '<cac:TaxTotal>'));
  assert.ok(at(x, '<cac:LegalMonetaryTotal>') < at(x, '<cac:InvoiceLine>'));
  // Kaçış karakterleri
  assert.ok(x.includes('Örnek &amp; Ayakkabı &lt;Ltd&gt;'));
});

test('UBL: e-Arşiv profili, TCKN alıcıda kişi adı, iade referansı', () => {
  const x = buildInvoiceUbl({ ...base, kind: 'EARSIV', isReturn: true, ref: { documentNo: 'ARS2026000000003', date: new Date('2026-12-01T10:00:00Z') },
    receiver: { taxId: '10000000146', name: 'Ali Veli Deneme', address: 'X Sk.', city: 'Ankara', district: 'Çankaya' } });
  assert.ok(x.includes('<cbc:ProfileID>EARSIVFATURA</cbc:ProfileID>'));
  assert.ok(x.includes('<cbc:InvoiceTypeCode>IADE</cbc:InvoiceTypeCode>'));
  assert.ok(x.includes('<cbc:ID schemeID="TCKN">10000000146</cbc:ID>'));
  assert.ok(x.includes('<cbc:FirstName>Ali Veli</cbc:FirstName><cbc:FamilyName>Deneme</cbc:FamilyName>'));
  assert.ok(x.includes('<cac:BillingReference><cac:InvoiceDocumentReference><cbc:ID>ARS2026000000003</cbc:ID>'));
});

test('UBL: tevkifat, istisna, döviz', () => {
  const tev = buildInvoiceUbl({ ...base, scenario: 'TICARI', type: 'TEVKIFAT', withholding: { code: '609', rate: 7 } });
  assert.ok(tev.includes('<cbc:ProfileID>TICARIFATURA</cbc:ProfileID>'));
  assert.ok(tev.includes('<cbc:InvoiceTypeCode>TEVKIFAT</cbc:InvoiceTypeCode>'));
  assert.ok(tev.includes('<cac:WithholdingTaxTotal>') && tev.includes('<cbc:TaxTypeCode>609</cbc:TaxTypeCode>') && tev.includes('<cbc:Percent>70</cbc:Percent>'));
  const ist = buildInvoiceUbl({ ...base, type: 'ISTISNA', exemption: { code: '301', reason: 'Mal ihracatı istisnası' } });
  assert.ok(ist.includes('<cbc:TaxExemptionReasonCode>301</cbc:TaxExemptionReasonCode>'));
  assert.ok(ist.includes('<cbc:TaxAmount currencyID="TRY">0.00</cbc:TaxAmount>'));
  const usd = buildInvoiceUbl({ ...base, currency: 'USD', exchangeRate: 42.1234 });
  assert.ok(usd.includes('<cbc:DocumentCurrencyCode>USD</cbc:DocumentCurrencyCode>'));
  assert.ok(usd.includes('<cac:PricingExchangeRate>') && usd.includes('<cbc:CalculationRate>42.1234</cbc:CalculationRate>'));
  assert.ok(usd.includes('currencyID="USD"'));
});

test('Zarf: WS-Security kullanıcı adı / şifre ve zaman damgası, kaçış', () => {
  const e = uyumEnvelope('kullanici', 'p<&>"', '<X/>', new Date('2026-12-10T08:00:00.000Z'));
  assert.ok(e.includes('<o:Username>kullanici</o:Username>'));
  assert.ok(e.includes('#PasswordText">p&lt;&amp;&gt;&quot;</o:Password>'));
  assert.ok(e.includes('<u:Created>2026-12-10T08:00:00.000Z</u:Created><u:Expires>2026-12-10T08:05:00.000Z</u:Expires>'));
  assert.ok(e.includes('<s:Body><X/></s:Body>'));
});

test('Durum eşlemesi', () => {
  assert.equal(mapInvoiceStatus('Queued'), 'SENT');
  assert.equal(mapInvoiceStatus('WaitingForAprovement'), 'SENT');
  assert.equal(mapInvoiceStatus('Approved'), 'ACCEPTED');
  assert.equal(mapInvoiceStatus('Declined'), 'REJECTED');
  assert.equal(mapInvoiceStatus('EArchivedCanceled'), 'CANCELLED');
  assert.equal(mapInvoiceStatus('Error'), 'ERROR');
  assert.equal(mapInvoiceStatus('Draft'), null);
  assert.equal(mapDespatchStatusEnum('PartialApproved'), 'ACCEPTED');
  assert.equal(mapDespatchStatusEnum('WaitingForApprovement'), 'SENT');
});

test('Yardımcılar: öznitelik, liste değerleri, UBL gömme', () => {
  assert.deepEqual(attrs('<a:Value Id="x" Number="TST&amp;1"/>', 'Value'), { Id: 'x', Number: 'TST&1' });
  assert.deepEqual(listValues('<Items><InvoiceId>abc2026000000001</InvoiceId></Items><Items><InvoiceId>X</InvoiceId></Items>', 'InvoiceId'), ['ABC2026000000001', 'X']);
  assert.equal(embedUbl('<?xml version="1.0" encoding="UTF-8"?><D><ext:UBLExtensions><ext:UBLExtension/></ext:UBLExtensions><cbc:ID>1</cbc:ID></D>'), '<D><cbc:ID>1</cbc:ID></D>');
});

// ── Bağdaştırıcı: fetch taklidi ──
type Call = { url: string; action: string; body: string };
function withFetch(responses: string[], fn: (calls: Call[]) => Promise<void>) {
  return async () => {
    const calls: Call[] = [];
    const orig = globalThis.fetch;
    globalThis.fetch = (async (url: any, init: any) => {
      calls.push({ url: String(url), action: init.headers.SOAPAction, body: init.body });
      const body = responses.shift() ?? '';
      const status = body.includes('<s:Fault>') ? 500 : 200;
      return new Response(`<s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/"><s:Body>${body}</s:Body></s:Envelope>`, { status });
    }) as any;
    try { await fn(calls); } finally { globalThis.fetch = orig; }
  };
}
const prov = () => new UyumsoftProvider({ username: 'deneme', password: 'gizli', serviceUrl: 'https://fatura.test/Integration', despatchUrl: 'https://fatura.test/DespatchIntegration' });

test('send: UBL içerik, alıcı, senaryo; numara yanıttan', withFetch([
  '<SendInvoiceResponse xmlns="http://tempuri.org/"><SendInvoiceResult IsSucceded="true" Message=""><Value Id="0f0e0d0c-1111-4222-8333-444455556666" Number="FTR2026000000007" InvoiceScenario="eInvoice"/></SendInvoiceResult></SendInvoiceResponse>',
], async (calls) => {
  const r = await prov().send('EFATURA', base, { alias: 'urn:mail:defaultpk@ornek.test' });
  assert.equal(r.documentNo, 'FTR2026000000007');
  const c = calls[0];
  assert.equal(c.url, 'https://fatura.test/Integration');
  assert.equal(c.action, '"http://tempuri.org/IIntegration/SendInvoice"');
  assert.ok(c.body.includes('<InvoiceInfo LocalDocumentId="0f0e0d0c-1111-4222-8333-444455556666"><Invoice xmlns:cac='));
  assert.ok(c.body.includes(invoiceUblContent(base)));
  assert.ok(c.body.includes('<TargetCustomer VknTckn="1234567891" Alias="urn:mail:defaultpk@ornek.test" Title="Örnek &amp; Ayakkabı &lt;Ltd&gt;"/>'));
  assert.ok(c.body.includes('<Scenario>eInvoice</Scenario>'));
  assert.ok(!c.body.includes('EArchiveInvoiceInfo'));
}));

test('send e-Arşiv: elektronik teslim, etiketsiz alıcı', withFetch([
  '<SendInvoiceResponse xmlns="http://tempuri.org/"><SendInvoiceResult IsSucceded="true"><Value Id="u" Number="ARS2026000000001"/></SendInvoiceResult></SendInvoiceResponse>',
], async (calls) => {
  await prov().send('EARSIV', { ...base, kind: 'EARSIV' }, { alias: 'x' });
  assert.ok(calls[0].body.includes('<EArchiveInvoiceInfo DeliveryType="Electronic"/><Scenario>eArchive</Scenario>'));
  assert.ok(calls[0].body.includes('<TargetCustomer VknTckn="1234567891" Title='));
}));

test('IsSucceded=false ve SOAP hatası EInvoiceError olur', withFetch([
  '<SendInvoiceResponse xmlns="http://tempuri.org/"><SendInvoiceResult IsSucceded="false" Message="Fatura numarası daha önce kullanılmış"/></SendInvoiceResponse>',
  '<s:Fault><faultcode>s:Security</faultcode><faultstring>An error occurred when verifying security for the message.</faultstring></s:Fault>',
], async () => {
  await assert.rejects(prov().send('EFATURA', base, {}), (e: any) => e instanceof EInvoiceError && /daha önce kullanılmış/.test(e.message));
  await assert.rejects(prov().ping(), (e: any) => e instanceof EInvoiceError && e.code === 'AUTH');
}));

test('checkUser: alıcı posta kutusu etiketi, irsaliye servisi', withFetch([
  '<GetUserAliassesResponse xmlns="http://tempuri.org/"><GetUserAliassesResult IsSucceded="true"><Value><Definition Identifier="1234567891" Title="ÖRNEK A.Ş."/><ReceiverboxAliases Alias="urn:mail:defaultpk@ornek.test" Enabled="true"/><SenderboxAliases Alias="urn:mail:defaultgb@ornek.test"/></Value></GetUserAliassesResult></GetUserAliassesResponse>',
  '<GetUserAliassesResponse xmlns="http://tempuri.org/"><GetUserAliassesResult IsSucceded="true"><Value><Definition Identifier="9" Title="T"/></Value></GetUserAliassesResult></GetUserAliassesResponse>',
], async (calls) => {
  assert.deepEqual(await prov().checkUser('1234567891'), { isUser: true, alias: 'urn:mail:defaultpk@ornek.test', title: 'ÖRNEK A.Ş.' });
  assert.deepEqual(await prov().despatchCheckUser('9'), { isUser: false, alias: null, title: 'T' });
  assert.equal(calls[1].url, 'https://fatura.test/DespatchIntegration');
  assert.equal(calls[1].action, '"http://tempuri.org/IDespatchIntegration/GetUserAliasses"');
}));

test('status, pdf, iptal (ETTN ile)', withFetch([
  '<QueryOutboxInvoiceStatusResponse xmlns="http://tempuri.org/"><QueryOutboxInvoiceStatusResult IsSucceded="true"><Value InvoiceId="u" Status="WaitingForAprovement" StatusCode="1100" Message=""/></QueryOutboxInvoiceStatusResult></QueryOutboxInvoiceStatusResponse>',
  `<GetOutboxInvoicePdfResponse xmlns="http://tempuri.org/"><GetOutboxInvoicePdfResult IsSucceded="true"><Value><Data>${Buffer.from('%PDF-1.4').toString('base64')}</Data></Value></GetOutboxInvoicePdfResult></GetOutboxInvoicePdfResponse>`,
  '<CancelEArchiveInvoiceResponse xmlns="http://tempuri.org/"><CancelEArchiveInvoiceResult IsSucceded="true" Value="true"/></CancelEArchiveInvoiceResponse>',
], async (calls) => {
  assert.deepEqual(await prov().status('EFATURA', 'u', 'X'), { status: 'SENT', code: '1100', message: 'Alıcı yanıtı bekleniyor' });
  assert.equal((await prov().pdf('EFATURA', 'u', 'X')).toString(), '%PDF-1.4');
  await prov().cancelArchive('ARS2026000000001', 10, 'u-ettn');
  assert.ok(calls[2].body.includes('<request InvoiceId="u-ettn" CancelDate="'));
}));

test('lastDocNo: her durum sorgulanır, ön eke uyan en büyük numara', withFetch(
  Array.from({ length: 10 }, (_, i) => `<GetOutboxInvoiceListResponse xmlns="http://tempuri.org/"><GetOutboxInvoiceListResult IsSucceded="true"><Value TotalCount="2">`
    + `<Items><InvoiceId>ARS2026${String(100 + i).padStart(9, '0')}</InvoiceId></Items><Items><InvoiceId>XYZ2026999999999</InvoiceId></Items></Value></GetOutboxInvoiceListResult></GetOutboxInvoiceListResponse>`),
  async (calls) => {
    assert.equal(await prov().lastDocNo('EARSIV', 'ARS2026'), 'ARS2026000000109');
    assert.equal(calls.length, 10);
    assert.ok(calls[0].body.includes('<CreateStartDate>2025-12-31T21:00:00</CreateStartDate>') && calls[0].body.includes('<Scenario>eArchive</Scenario>'));
  }));

test('sendDespatch: UBL kökü gömülür, alıcı bilgisi', withFetch([
  '<SendDespatchResponse xmlns="http://tempuri.org/"><SendDespatchResult IsSucceded="true"><Value Id="d" Number="IRS2026000000001"/></SendDespatchResult></SendDespatchResponse>',
], async (calls) => {
  const xml = '<?xml version="1.0" encoding="UTF-8"?><DespatchAdvice xmlns="urn:oasis:names:specification:ubl:schema:xsd:DespatchAdvice-2"><ext:UBLExtensions><ext:UBLExtension/></ext:UBLExtensions><cbc:UUID>d-uuid</cbc:UUID></DespatchAdvice>';
  const r = await prov().sendDespatch(xml, 'urn:mail:irsaliyepk@ornek.test', { taxId: '1234567891', name: 'A & B' });
  assert.equal(r.documentNo, 'IRS2026000000001');
  assert.ok(calls[0].body.includes('<DespatchInfo LocalDocumentId="d-uuid"><DespatchAdvice xmlns="urn:oasis:names:specification:ubl:schema:xsd:DespatchAdvice-2"><cbc:UUID>'));
  assert.ok(calls[0].body.includes('<TargetCustomer VknTckn="1234567891" Alias="urn:mail:irsaliyepk@ornek.test" Title="A &amp; B"/></DespatchInfo>'));
}));

test('Ayarlar: Uyumsoft firma kodu istemez, kullanıcı adı ister; varsayılan adresler', () => {
  const s = { provider: 'uyumsoft', usernameEnc: encryptSecret('deneme'), passwordEnc: encryptSecret('x'), testMode: true };
  assert.deepEqual(credentials(s), { provider: 'uyumsoft', username: 'deneme', password: 'x', corporateCode: '', serviceUrl: UYUMSOFT_INVOICE_URL_TEST, despatchUrl: UYUMSOFT_DESPATCH_URL_TEST });
  assert.equal(credentials({ ...s, usernameEnc: null }), null);
  assert.equal(credentials({ ...s, testMode: false })?.serviceUrl, UYUMSOFT_INVOICE_URL);
  const v = toView(s, {});
  assert.equal(v.integrator.provider, 'uyumsoft');
  assert.equal(v.integrator.configured, true);

  const ok = parseInput({ integrator: { provider: 'uyumsoft', username: 'deneme', password: 'x', serviceUrl: UYUMSOFT_INVOICE_URL, invoiceTestUrl: N11FATURAM_URL } });
  assert.ok(!('error' in ok));
  if (!('error' in ok)) {
    assert.equal(ok.settings.provider, 'uyumsoft');
    // Varsayılan (ya da diğer entegratörün varsayılanı) saklanmaz
    assert.equal(ok.settings.serviceUrl, null);
    assert.equal(ok.settings.invoiceTestUrl, null);
  }
  assert.deepEqual(parseInput({ integrator: { provider: 'uyumsoft', password: 'x' } }), { error: 'Uyumsoft için web servis kullanıcı adı gerekli' });
  const n11 = parseInput({ integrator: {} });
  assert.ok(!('error' in n11) && n11.settings.provider === 'n11faturam');
});

// ── Gelen belgeler ──
const INBOX_ITEM = '<Items><InvoiceId>DNM2026000000005</InvoiceId><DocumentId>AAF47E2F-864E-5958-9AE3-EBE9C5B167C1</DocumentId><Type>ComercialInvoice</Type>'
  + '<TargetTcknVkn>3333333330</TargetTcknVkn><TargetTitle>Deneme Hammadde A.Ş.</TargetTitle><Status>WaitingForAprovement</Status>'
  + '<ExecutionDate>2026-12-07T10:30:00</ExecutionDate><PayableAmount>180.6000</PayableAmount><TaxTotal>30.1000</TaxTotal>'
  + '<DocumentCurrencyCode>TRY</DocumentCurrencyCode><InvoiceTipType>Return</InvoiceTipType></Items>';

test('gelen fatura liste kalemi: ETTN küçük harf, gönderen, tutar, profil ve tip kodları, Türkiye saati', () => {
  assert.deepEqual(parseInboxInvoice(INBOX_ITEM), {
    uuid: 'aaf47e2f-864e-5958-9ae3-ebe9c5b167c1', documentNo: 'DNM2026000000005', issueDate: new Date('2026-12-07T07:30:00Z'),
    senderTaxId: '3333333330', senderName: 'Deneme Hammadde A.Ş.', currency: 'TRY', payable: 180.6, taxTotal: 30.1,
    profile: 'TICARIFATURA', typeCode: 'IADE',
  });
  assert.equal(parseInboxInvoice('<Items><InvoiceId>X</InvoiceId></Items>'), null);
});

test('gelen irsaliye liste kalemi ve UBL kalemleri', () => {
  const d = parseInboxDespatch('<Items><DespatchId>01A26BF3-0000-4000-8000-000000000001</DespatchId><DespatchNumber>DRP2026000000282</DespatchNumber>'
    + '<IssueDate>2026-12-12T23:30:36</IssueDate><TargetTcknVkn>3333333330</TargetTcknVkn><TargetTitle>Deneme A.Ş.</TargetTitle><ProfileTypeEnum>Base</ProfileTypeEnum>'
    + '<Lines><InboxDespatchListItemLine><DespatchId>yanlis</DespatchId></InboxDespatchListItemLine></Lines></Items>');
  assert.equal(d?.uuid, '01a26bf3-0000-4000-8000-000000000001');
  assert.equal(d?.documentNo, 'DRP2026000000282');
  assert.equal(d?.profile, 'TEMELIRSALIYE');
  assert.equal(d?.issueDate?.toISOString(), '2026-12-12T20:30:36.000Z');
  assert.deepEqual(despatchLines('<cac:DespatchLine><cbc:ID>1</cbc:ID><cbc:DeliveredQuantity unitCode="PR">120</cbc:DeliveredQuantity></cac:DespatchLine>'
    + '<cac:DespatchLine><cbc:ID>2</cbc:ID><cbc:DeliveredQuantity unitCode="KGM">2.5</cbc:DeliveredQuantity></cac:DespatchLine>'), [{ id: '1', qty: 120 }, { id: '2', qty: 2.5 }]);
});

test('incoming: tarih aralığı yerel saat, durum filtresi yok, sayfalar dolaşılır', withFetch([
  `<GetInboxInvoiceListResponse xmlns="http://tempuri.org/"><GetInboxInvoiceListResult IsSucceded="true"><Value PageIndex="0" PageSize="100" TotalCount="2" TotalPages="2">${INBOX_ITEM}</Value></GetInboxInvoiceListResult></GetInboxInvoiceListResponse>`,
  `<GetInboxInvoiceListResponse xmlns="http://tempuri.org/"><GetInboxInvoiceListResult IsSucceded="true"><Value PageIndex="1" PageSize="100" TotalCount="2" TotalPages="2">${INBOX_ITEM.replace('DNM2026000000005', 'DNM2026000000006')}</Value></GetInboxInvoiceListResult></GetInboxInvoiceListResponse>`,
], async (calls) => {
  const l = await prov().incoming(new Date('2026-12-01T00:00:00Z'), new Date('2026-12-15T00:00:00Z'));
  assert.deepEqual(l.map(x => x.documentNo), ['DNM2026000000005', 'DNM2026000000006']);
  assert.equal(calls.length, 2);
  assert.ok(calls[0].body.includes('<ExecutionStartDate>2026-12-01T03:00:00</ExecutionStartDate><ExecutionEndDate>2026-12-15T03:00:00</ExecutionEndDate>'));
  assert.ok(!calls[0].body.includes('<Status>'));
  assert.ok(calls[1].body.includes('PageIndex="1"'));
}));

test('respond: ticari faturaya kabul / red', withFetch([
  '<SendDocumentResponseResponse xmlns="http://tempuri.org/"><SendDocumentResponseResult IsSucceded="true" Value="true"/></SendDocumentResponseResponse>',
  '<SendDocumentResponseResponse xmlns="http://tempuri.org/"><SendDocumentResponseResult IsSucceded="true" Value="true"/></SendDocumentResponseResponse>',
], async (calls) => {
  await prov().respond('u1', true);
  await prov().respond('u2', false, 'Fiyat hatalı <!>');
  assert.ok(calls[0].body.includes('<InvoiceId>u1</InvoiceId><ResponseStatus>Approved</ResponseStatus></DocumentResponseInfo>'));
  assert.ok(calls[1].body.includes('<ResponseStatus>Declined</ResponseStatus><Reason>Fiyat hatalı &lt;!&gt;</Reason>'));
}));

test('respondDespatch: irsaliye kalemleriyle teslim alındı belgesi (red: tümü reddedildi)', withFetch([
  `<GetInboxDespatchesDataResponse xmlns="http://tempuri.org/"><GetInboxDespatchesDataResult IsSucceded="true"><Value><Items><Data>${Buffer.from('<DespatchAdvice><cac:DespatchLine><cbc:ID>1</cbc:ID><cbc:DeliveredQuantity unitCode="PR">12</cbc:DeliveredQuantity></cac:DespatchLine></DespatchAdvice>').toString('base64')}</Data></Items></Value></GetInboxDespatchesDataResult></GetInboxDespatchesDataResponse>`,
  '<SendReceiptAdviceResponse xmlns="http://tempuri.org/"><SendReceiptAdviceResult IsSucceded="true" Value="true"/></SendReceiptAdviceResponse>',
], async (calls) => {
  await prov().respondDespatch('d1', false, 'Eksik geldi');
  assert.ok(calls[0].body.includes('<DespatchIds>d1</DespatchIds>'));
  const b = calls[1].body;
  assert.equal(calls[1].action, '"http://tempuri.org/IDespatchIntegration/SendReceiptAdvice"');
  assert.ok(b.includes('<InboxDespatchId>d1</InboxDespatchId><Note>Eksik geldi</Note>'));
  assert.ok(b.includes('<LineId>1</LineId><ReceivedQuantity>0</ReceivedQuantity><RejectedQuantity>12</RejectedQuantity><RejectReason>Eksik geldi</RejectReason>'));
}));

test('UBL: ilk cbc:Note ödenecek tutarın yazısı, belge notları ardından', async () => {
  const { amountInWords } = await import('../../lib/einvoice/amount-words');
  const x = invoiceUblContent({ ...base, notes: ['Banka: Deneme'] });
  const t = computeTotals(base.lines, 20);
  assert.ok(x.includes(`<cbc:InvoiceTypeCode>SATIS</cbc:InvoiceTypeCode><cbc:Note>${amountInWords(t.payable)}</cbc:Note><cbc:Note>Banka: Deneme</cbc:Note><cbc:DocumentCurrencyCode>`));
});
