// Nilvera, NES, İzibiz, QNB eSolutions ve EDM bağdaştırıcıları. Çalıştırma: npm run test:unit
// Dış servise istek gitmez: fetch taklit edilir. İzibiz yanıtları test ortamının, diğerleri entegratör belgelerinin biçimindedir.
import { test } from 'node:test';
process.env.EINVOICE_SECRET_KEY ??= 'unit-test-key';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import type { DocInput } from '../../lib/einvoice/invoice-doc';
import { EInvoiceError, type EInvoiceProvider } from '../../lib/einvoice/provider';
import { INTEGRATORS, credentialsComplete } from '../../lib/einvoice/integrators';
import { credentials, parseInput, toView } from '../../lib/einvoice/settings';
import { eitherCase, gibError, isMissing, mapFlowStatus, newestBackwards, pickAlias, splitRange, stripMultipart, trDate, zipBase64 } from '../../lib/einvoice/soap';
import { NilveraProvider, mapNilveraStatus } from '../../lib/einvoice/nilvera';
import { NesProvider, mapNesStatus } from '../../lib/einvoice/nes';
import { IzibizProvider } from '../../lib/einvoice/izibiz';
import { QnbProvider, mapQnbStatus, qnbArchiveUrl } from '../../lib/einvoice/qnb';
import { EdmProvider } from '../../lib/einvoice/edm';
import { ublTaxTotal } from '../../lib/einvoice/incoming';

const UUID = '0f0e0d0c-1111-4222-8333-444455556666';
const base: DocInput = {
  documentNo: 'FTR2026000000007', uuid: UUID, kind: 'EFATURA', isReturn: false, issuedAt: new Date('2026-12-10T08:30:00.000Z'), currency: 'TRY', vatRate: 20,
  sender: { taxId: '1234567890', name: 'Deneme Taban A.Ş.', taxOffice: 'Merter', address: 'Deneme Sk. 1', city: 'İstanbul', district: 'Güngören' },
  receiver: { taxId: '1234567891', name: 'Örnek Ayakkabı Ltd', taxOffice: 'Bayrampaşa', address: 'Örnek Cd. 5', city: 'İstanbul', district: 'Bayrampaşa' },
  lines: [{ name: 'Kauçuk taban', quantity: 10, unit: 'çift', unitPrice: 5 }],
};
const b64 = (s: string) => Buffer.from(s, 'utf8').toString('base64');
const PDF = b64('%PDF-1.4 deneme');

type Call = { url: string; method: string; headers: Record<string, string>; action?: string; body: any };
type Reply = string | { status?: number; json?: unknown; body?: string };
const soap = (body: string) => `<S:Envelope xmlns:S="http://schemas.xmlsoap.org/soap/envelope/"><S:Body>${body}</S:Body></S:Envelope>`;
/** Yanıtlar sırayla verilir; metin SOAP gövdesidir */
function withFetch(replies: Reply[], fn: (calls: Call[]) => Promise<void>) {
  return async () => {
    const calls: Call[] = [], orig = globalThis.fetch;
    globalThis.fetch = (async (url: any, init: any) => {
      const headers = Object.fromEntries(Object.entries(init.headers ?? {}).map(([k, v]) => [k.toLowerCase(), String(v)]));
      calls.push({ url: String(url), method: init.method ?? 'GET', headers, action: headers.soapaction, body: init.body });
      const r = replies.shift();
      if (r === undefined) throw new Error(`beklenmeyen istek: ${url}`);
      if (typeof r === 'string') return new Response(soap(r), { status: r.includes('Fault>') ? 500 : 200 });
      return new Response(r.json === undefined ? r.body ?? '' : JSON.stringify(r.json), { status: r.status ?? 200 });
    }) as any;
    try { await fn(calls); assert.equal(replies.length, 0, 'kullanılmayan yanıt kaldı'); } finally { globalThis.fetch = orig; }
  };
}
let n = 0; // oturum önbelleği testler arasında paylaşılmasın
const soapCred = () => ({ username: `u${++n}`, password: 'p<&>', serviceUrl: 'https://fatura.test/ws', despatchUrl: 'https://irsaliye.test/ws' });
const rest = { password: 'ANAHTAR', serviceUrl: 'https://api.test', despatchUrl: 'https://api.test' };
const code = (c: string) => (e: unknown) => e instanceof EInvoiceError && e.code === c;

// ---- Tablo ve ayarlar
test('entegratör tablosu: adresler https, kimlik alanları tam', () => {
  assert.deepEqual(INTEGRATORS.map((x) => x.id), ['n11faturam', 'uyumsoft', 'nilvera', 'nes', 'izibiz', 'qnb', 'edm']);
  for (const d of INTEGRATORS) for (const u of Object.values(d.urls)) assert.ok(new URL(u).protocol === 'https:', `${d.id} ${u}`);
  assert.equal(credentialsComplete('nilvera', { password: 'x' }), true);
  assert.equal(credentialsComplete('nes', { password: '' }), false);
  assert.equal(credentialsComplete('edm', { password: 'x' }), false);
  assert.equal(credentialsComplete('qnb', { username: 'u', password: 'x' }), true);
});
test('ayarlar: API anahtarlı entegratörde kullanıcı adı istenmez; diğerlerinde zorunlu', () => {
  const run = (integrator: any) => parseInput({ integrator }) as any;
  const ok = run({ provider: 'nilvera', password: '  ANAHTAR  ' });
  assert.ok(!ok.error, ok.error);
  const row = { ...ok.settings, testMode: true };
  assert.equal(row.provider, 'nilvera');
  assert.equal(credentials(row)!.password, 'ANAHTAR');
  assert.equal(credentials(row)!.serviceUrl, 'https://apitest.nilvera.com');
  assert.equal(toView(row, null).integrator.configured, true);
  assert.match(run({ provider: 'izibiz', password: 'x' }).error, /İzibiz için web servis kullanıcı adı gerekli/);
  assert.match(run({ provider: 'edm', password: 'x' }).error, /EDM için web servis kullanıcı adı gerekli/);
});

// ---- Ortak yardımcılar
test('durum, etiket ve tarih yardımcıları', () => {
  assert.equal(mapFlowStatus('SEND - WAIT_GIB_RESPONSE'), 'SENT');
  assert.equal(mapFlowStatus('ACCEPTED - SUCCEED'), 'ACCEPTED');
  assert.equal(mapFlowStatus('REJECTED - SUCCEED'), 'REJECTED');
  assert.equal(mapFlowStatus('REJECT - PROCESSING'), 'SENT');
  assert.equal(mapFlowStatus('ACCEPT - FAILED'), 'SENT');
  assert.equal(mapFlowStatus('SEND - FAILED'), 'ERROR');
  assert.equal(mapFlowStatus('SEND - PROCESSING', '1163'), 'ERROR');
  assert.equal(gibError('1300'), false);
  assert.equal(pickAlias(['urn:mail:ozelpk@a.test', 'urn:mail:defaultpk@a.test']), 'urn:mail:defaultpk@a.test');
  assert.equal(trDate('2026-12-10')!.toISOString(), '2026-12-09T21:00:00.000Z');
  assert.equal(stripMultipart(`--x\r\nContent-Type: a\r\n\r\n${soap('<a/>')}\r\n--x--`), soap('<a/>'));
});
test('splitRange: sınıra ulaşan aralık bölünür, istek bütçesi aşılmaz', async () => {
  const seen: string[] = [];
  const rows = await splitRange('2026-12-01', '2026-12-04', 2, async (a, b) => { seen.push(`${a}/${b}`); return a === b ? [a] : ['x', 'y']; });
  assert.deepEqual(rows, ['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04']);
  assert.equal(new Set(seen).size, seen.length);
  await assert.rejects(newestBackwards('ABC2026', new Date('2026-12-20T09:00:00Z'), async (a, b, budget) => { await splitRange(a, b, 1, async () => ['x'], budget); return null; }), code('TOO_MANY'));
  assert.equal(await newestBackwards('ABC2026', new Date('2026-12-20T09:00:00Z'), async () => 'ABC2026000000003'), 'ABC2026000000003');
});
test('eitherCase: yalnız "bulunamadı"da diğer yazım denenir', async () => {
  const tried: string[] = [];
  assert.equal(await eitherCase(UUID, () => false, async (id) => { tried.push(id); return id === UUID ? 1 : null; }), 1);
  assert.deepEqual(tried, [UUID.toUpperCase(), UUID]);
  let k = 0;
  await assert.rejects(eitherCase(UUID, () => false, async () => { k++; throw new EInvoiceError('ağ', 'NETWORK'); }), code('NETWORK'));
  assert.equal(k, 1); // gönderilmiş olabilecek istek yinelenmez
});
test('isMissing: seri hatası "belge yok" sayılmaz', () => {
  const m = (t: string, c = '10013') => isMissing(new EInvoiceError(t, c));
  assert.equal(m('Gönderilen istek geçersizdir.( Gönderilen kritere uygun fatura bulunamadı!)'), true);
  assert.equal(m("0F0E ettn'li belge bulunamadı"), true);
  assert.equal(m('Belirtilen kritere uygun kayıt bulunamamıştır.', '10008'), true);
  assert.equal(m('Geçersiz istek. Sistem üzerinde aktif ve varsayılan bir seri ön eki bulunamadı.'), false);
});
test('ublTaxTotal: belge düzeyi vergi; kalem ve tevkifat sayılmaz', () => {
  assert.equal(ublTaxTotal('<Invoice><cac:WithholdingTaxTotal><cbc:TaxAmount currencyID="TRY">9</cbc:TaxAmount></cac:WithholdingTaxTotal><cac:TaxTotal>\n<cbc:TaxAmount currencyID="TRY">20.50</cbc:TaxAmount></cac:TaxTotal><cac:InvoiceLine><cac:TaxTotal><cbc:TaxAmount>7</cbc:TaxAmount></cac:TaxTotal></cac:InvoiceLine></Invoice>'), 20.5);
  assert.equal(ublTaxTotal('<Invoice><cac:InvoiceLine><cac:TaxTotal><cbc:TaxAmount>7</cbc:TaxAmount></cac:TaxTotal></cac:InvoiceLine></Invoice>'), null);
});

// ---- Nilvera
test('Nilvera: mükellef, gönderim ve gelen fatura', withFetch([
  { json: [{ Name: 'urn:mail:defaultpk@ornek.test', Title: 'ÖRNEK' }] }, { json: { UUID, InvoiceNumber: 'FTR2026000000007' } },
  { json: { TotalPages: 1, Content: [{ UUID: UUID.toUpperCase(), InvoiceNumber: 'ABC2026000000001', IssueDate: '2026-12-10T00:00:00', SenderTaxNumber: '1234567891', SenderName: 'ÖRNEK', CurrencyCode: 'TRY', PayableAmount: 120, TaxTotalAmount: 20, InvoiceProfile: 'TICARIFATURA', InvoiceType: 'SATIS' }] } },
], async (calls) => {
  const p = new NilveraProvider(rest);
  assert.deepEqual(await p.checkUser('1234567891'), { isUser: true, alias: 'urn:mail:defaultpk@ornek.test', title: 'ÖRNEK' });
  assert.equal(calls[0].headers.authorization, 'Bearer ANAHTAR');
  assert.equal((await p.send('EFATURA', base, { alias: 'urn:mail:defaultpk@ornek.test' })).documentNo, 'FTR2026000000007');
  assert.equal(calls[1].method, 'POST');
  assert.ok(calls[1].url.startsWith('https://api.test/einvoice/Send/Xml?Alias=urn'));
  assert.match(await (calls[1].body.get('file') as Blob).text(), /<cbc:ID>FTR2026000000007<\/cbc:ID>/);
  const [x] = await p.incoming(new Date('2026-12-01'), new Date('2026-12-11'));
  assert.equal(x.uuid, UUID); assert.equal(x.payable, 120); assert.equal(x.taxTotal, 20);
}));
test('Nilvera: durumlar ve hatalı anahtar', withFetch([{ status: 401, body: '' }], async () => {
  assert.equal(mapNilveraStatus('EFATURA', { InvoiceStatus: { Code: 'succeed' }, Answer: { AnswerCode: 'approved' } }).status, 'ACCEPTED');
  assert.equal(mapNilveraStatus('EFATURA', { InvoiceStatus: { Code: 'succeed' }, Answer: { AnswerCode: 'rejected', AnswerNote: 'fiyat' } }).message, 'Reddedildi: fiyat');
  assert.equal(mapNilveraStatus('EFATURA', { InvoiceStatus: { Code: 'error', Description: 'Hata' } }).status, 'ERROR');
  assert.equal(mapNilveraStatus('EARSIV', { StatusCode: 'succeed', CancelStatus: true }).status, 'CANCELLED');
  await assert.rejects(new NilveraProvider(rest).ping(), code('AUTH'));
}));

// ---- NES
test('NES: gönderici etiketi bulunur; bulunamazsa belge gönderilmez', withFetch([
  { json: { title: 'BİZ', aliases: [{ alias: 'urn:mail:defaultgb@biz.test' }] } }, { json: { id: UUID, documentNumber: 'FTR2026000000007' } }, { status: 404, body: '' },
], async (calls) => {
  const p = new NesProvider(rest);
  assert.equal((await p.send('EFATURA', base, { alias: 'urn:mail:defaultpk@ornek.test' })).documentNo, 'FTR2026000000007');
  assert.equal(calls[1].body.get('SenderAlias'), 'urn:mail:defaultgb@biz.test');
  assert.equal(calls[1].body.get('ReceiverAlias'), 'urn:mail:defaultpk@ornek.test');
  await assert.rejects(p.send('EFATURA', base, {}), code('NO_SENDER_ALIAS'));
  await assert.rejects(p.respondDespatch(), code('NOT_SUPPORTED'));
}));
test('NES: durumlar', () => {
  assert.equal(mapNesStatus('EFATURA', { documentAnswer: 'Rejected', incomingAnswer: { answerNote: 'eksik' } }).message, 'Reddedildi: eksik');
  assert.equal(mapNesStatus('EFATURA', { recordStatus: 'Error', errorDescription: 'Şema' }).status, 'ERROR');
  assert.equal(mapNesStatus('EIRSALIYE', { outgoingStatus: 'x', despatchAnswer: 'Answered' }).status, 'SENT');
  assert.equal(mapNesStatus('EARSIV', { archiveDocumentStatus: 'Signed' }).status, 'SENT');
});

// ---- İzibiz
const LOGIN = '<LoginResponse><SESSION_ID xmlns="">S-1</SESSION_ID></LoginResponse>';
const missing = '<R><ERROR_TYPE xmlns=""><ERROR_CODE>10013</ERROR_CODE><ERROR_SHORT_DES>Gönderilen kritere uygun fatura bulunamadı!</ERROR_SHORT_DES></ERROR_TYPE></R>';
test('İzibiz: durum ETTN\'nin büyük harfiyle sorulur, yoksa küçük harfle; hiç yoksa hata değil', withFetch([
  LOGIN, missing, `<R><INVOICE_STATUS xmlns="" UUID="${UUID}"><HEADER><STATUS>REJECTED - SUCCEED</STATUS><STATUS_DESCRIPTION>RED</STATUS_DESCRIPTION><GIB_STATUS_CODE>1300</GIB_STATUS_CODE></HEADER></INVOICE_STATUS></R>`, missing, missing,
], async (calls) => {
  const p = new IzibizProvider(soapCred());
  assert.equal((await p.status('EFATURA', UUID)).status, 'REJECTED');
  assert.ok(calls[1].body.includes(UUID.toUpperCase()));
  assert.ok(calls[2].body.includes(UUID));
  assert.deepEqual(await p.status('EFATURA', UUID), { status: null, message: 'Belge entegratörde bulunamadı' });
}));
test('İzibiz: e-Arşiv PDF\'i liste işleminden okunur', withFetch([LOGIN, `<R><INVOICE xmlns=""><CONTENT>${PDF}</CONTENT></INVOICE></R>`], async (calls) => {
  assert.equal((await new IzibizProvider(soapCred()).pdf('EARSIV', UUID)).subarray(0, 4).toString(), '%PDF');
  assert.ok(calls[1].body.includes('GetEArchiveInvoiceListRequest'));
}));

// ---- QNB eSolutions
const qnb = () => new QnbProvider({ ...soapCred(), corporateCode: 'ERP01' }, async () => '1234567890');
test('QNB: gönderim özeti (MD5), sıra ve wsse başlığı', withFetch(['<belgeGonderExtResponse><return><belgeOid>oid1</belgeOid></return></belgeGonderExtResponse>'], async (calls) => {
  assert.equal((await qnb().send('EFATURA', base, { alias: 'urn:mail:defaultpk@ornek.test' })).code, 'oid1');
  const b: string = calls[0].body;
  assert.ok(b.includes('<wsse:UsernameToken><wsse:Username>')); // sunucu yalnız bu öneki tanıyor
  assert.ok(b.includes('<wsse:Password>p&lt;&amp;&gt;</wsse:Password>'));
  const data = Buffer.from(b.match(/<veri>([^<]+)</)![1], 'base64');
  assert.equal(b.match(/<belgeHash>([^<]+)</)![1], createHash('md5').update(data).digest('hex').toUpperCase());
  const order = ['vergiTcKimlikNo', 'belgeTuru', 'belgeNo', 'veri', 'belgeHash', 'mimeType', 'belgeVersiyon', 'erpKodu', 'alanEtiket'].map((t) => b.indexOf(`<${t}>`));
  assert.deepEqual(order, [...order].sort((x, y) => x - y)); assert.ok(order[0] > 0);
}));
test('QNB: durumlar', () => {
  const s = (x: string) => mapQnbStatus(x).status;
  assert.equal(s(''), null);
  assert.equal(s('<durum>1</durum>'), 'SENT');
  assert.equal(s('<durum>2</durum><aciklama>şema</aciklama>'), 'ERROR');
  assert.equal(s('<durum>3</durum><gonderimDurumu>4</gonderimDurumu><yanitDurumu>2</yanitDurumu>'), 'ACCEPTED');
  assert.equal(s('<durum>3</durum><yanitDurumu>1</yanitDurumu>'), 'REJECTED');
  assert.equal(s('<durum>3</durum><yanitDurumu>-1</yanitDurumu><gonderimCevabiKodu>1172</gonderimCevabiKodu>'), 'ERROR');
  assert.equal(s('<durum>3</durum><gonderimDurumu>-2</gonderimDurumu>'), 'CANCELLED');
});
test('QNB: e-Arşiv kendi adresine JSON girdiyle gider; hata kodu ve giriş hatası', withFetch([
  '<r><return><resultCode>AE00000</resultCode><resultText>Başarılı</resultText></return></r>', '<r><return><resultCode>AE00012</resultCode><resultText>Fatura no kullanılmış</resultText></return></r>',
  '<S:Fault><faultcode>S:Server</faultcode><faultstring>MessageCode:username.pwd.mismatch</faultstring></S:Fault>',
], async (calls) => {
  await qnb().send('EARSIV', { ...base, kind: 'EARSIV' }, {});
  assert.equal(calls[0].url, 'https://earsivtest.qnbesolutions.com.tr/earsiv/ws/EarsivWebService');
  const input = JSON.parse(calls[0].body.match(/<input>([^<]+)</)![1].replace(/&quot;/g, '"'));
  assert.equal(input.islemId, UUID.toUpperCase()); assert.equal(input.vkn, '1234567890'); assert.equal(input.numaraVerilsinMi, '0');
  await assert.rejects(qnb().send('EARSIV', { ...base, kind: 'EARSIV' }, {}), /Fatura no kullanılmış/);
  await assert.rejects(qnb().ping(), code('AUTH'));
  assert.equal(qnbArchiveUrl('https://connector.qnbesolutions.com.tr/connector/ws/connectorService'), 'https://earsiv.qnbesolutions.com.tr/earsiv/ws/EarsivWebService');
}));
test('QNB: gelen fatura vergisi bilinmez (null); içerik zip gelir', withFetch([
  `<r><return><belgeNo>ABC2026000000001</belgeNo><belgeSiraNo>5</belgeSiraNo><belgeTarihi>20261210</belgeTarihi><ettn>${UUID.toUpperCase()}</ettn><gonderenVknTckn>1234567891</gonderenVknTckn><saticiUnvan>ÖRNEK</saticiUnvan><odenecekTutar>120.0</odenecekTutar><odenecekTutarDovizCinsi>TRY</odenecekTutarDovizCinsi></return></r>`,
  `<r><return>${zipBase64('a.xml', '<Invoice/>')}</return></r>`,
], async () => {
  const p = qnb();
  const [x] = await p.incoming(new Date('2026-12-01'), new Date('2026-12-11'));
  assert.deepEqual([x.uuid, x.payable, x.taxTotal, x.issueDate!.toISOString()], [UUID, 120, null, '2026-12-09T21:00:00.000Z']);
  assert.equal((await p.incomingXml(UUID)).toString(), '<Invoice/>');
  await assert.rejects(p.lastDocNo(), code('NOT_SUPPORTED'));
}));

// ---- EDM
const EDM_LOGIN = '<LoginResponse xmlns="http://tempuri.org/"><SESSION_ID xmlns="">E-1</SESSION_ID></LoginResponse>';
test('EDM: kök eleman ad alanlı, alt elemanlar ad alansız; gönderici etiketi sorulur', withFetch([
  EDM_LOGIN, '<R><USER xmlns=""><ALIAS>urn:mail:defaultpk@biz.test</ALIAS><UNIT>PK</UNIT></USER><USER xmlns=""><ALIAS>urn:mail:defaultgb@biz.test</ALIAS><UNIT>GB</UNIT></USER></R>', `<R><INVOICE xmlns="" UUID="${UUID}" ID="FTR2026000000007"/></R>`,
], async (calls) => {
  const r = await new EdmProvider(soapCred()).send('EFATURA', base, { alias: 'urn:mail:defaultpk@ornek.test' });
  assert.equal(r.documentNo, 'FTR2026000000007');
  assert.match(calls[0].body, /<w:LoginRequest xmlns:w="http:\/\/tempuri\.org\/"><REQUEST_HEADER>/);
  assert.match(calls[0].action!, /LoginRequest/);
  assert.ok(calls[2].body.includes('<SESSION_ID>E-1</SESSION_ID>'));
  assert.ok(calls[2].body.includes('<SENDER vkn="1234567890" alias="urn:mail:defaultgb@biz.test"/><RECEIVER vkn="1234567891" alias="urn:mail:defaultpk@ornek.test"/>'));
}));
test('EDM: hatalı şifre AUTH; portal yanıtları açıkça desteklenmez', withFetch([
  '<S:Fault><faultcode>S:Client</faultcode><faultstring>x</faultstring><detail><RequestFault><ERROR_CODE>1</ERROR_CODE><ERROR_SHORT_DES>Kullanıcı Bulunamadı!</ERROR_SHORT_DES></RequestFault></detail></S:Fault>',
], async () => {
  const p = new EdmProvider(soapCred());
  await assert.rejects(p.ping(), code('AUTH'));
  await assert.rejects(p.respond(), code('NOT_SUPPORTED'));
  await assert.rejects(p.respondDespatch(), code('NOT_SUPPORTED'));
}));

test('hepsi sağlayıcı arayüzünü tamamlar', () => {
  const all: EInvoiceProvider[] = [new NilveraProvider(rest), new NesProvider(rest), new IzibizProvider(soapCred()), qnb(), new EdmProvider(soapCred())];
  for (const p of all) for (const m of ['ping', 'checkUser', 'send', 'status', 'pdf', 'xml', 'lastDocNo', 'cancelArchive', 'incoming', 'respond', 'sendDespatch', 'incomingDespatches', 'respondDespatch'] as const) assert.equal(typeof p[m], 'function', m);
});
