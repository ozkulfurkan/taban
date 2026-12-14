// e-Belge altyapısı: şifreleme, alan doğrulamaları, ayar girdisi ve SOAP yardımcıları. Çalıştırma: npm run test:unit
import { test } from 'node:test';
import assert from 'node:assert/strict';

process.env.EINVOICE_SECRET_KEY = 'unit-test-key';
import { decryptSecret, encryptSecret } from '../../lib/einvoice/secret';
import { isPlate, isTckn, normalizePlate } from '../../lib/einvoice/validators';
import { credentials, parseInput, toView, invoiceServiceUrl, despatchServiceUrl, DEFAULT_WS_USER, N11FATURAM_URL, DESPATCH_URL_LIVE, DESPATCH_URL_TEST, INVOICE_URL_TEST } from '../../lib/einvoice/settings';
import { soapEnvelope, xmlValue } from '../../lib/einvoice/digitalplanet';

test('şifreleme: gidiş-dönüş, her seferinde farklı şifreli metin, bozuk/yabancı değer null', () => {
  const a = encryptSecret('Gizli şifre 123');
  const b = encryptSecret('Gizli şifre 123');
  assert.notEqual(a, b);
  assert.ok(!a.includes('Gizli'));
  assert.equal(decryptSecret(a), 'Gizli şifre 123');
  assert.equal(decryptSecret(a.slice(0, -2) + 'xx'), null);
  assert.equal(decryptSecret('düz metin'), null);
  assert.equal(decryptSecret(null), null);
  process.env.EINVOICE_SECRET_KEY = 'baska-anahtar';
  assert.equal(decryptSecret(a), null);
  process.env.EINVOICE_SECRET_KEY = 'unit-test-key';
});

test('TCKN algoritması ve plaka biçimi', () => {
  assert.equal(isTckn('10000000146'), true);
  assert.equal(isTckn('10000000147'), false);
  assert.equal(isTckn('01234567890'), false);
  assert.equal(isTckn('1234'), false);
  assert.equal(normalizePlate('34 abc 123'), '34ABC123');
  assert.equal(normalizePlate('34-ki-504'), '34KI504');
  for (const p of ['34ABC123', '35BJB409', '41D6607', '34NL0307']) assert.equal(isPlate(p), true, p);
  for (const p of ['00ABC12', '34123', 'ABC123', '99A1234']) assert.equal(isPlate(p), false, p);
});

test('ayar girdisi: e-posta, plaka, şoför, firma kodu, seri doğrulaması', () => {
  const ok = parseInput({
    notifyEmails: ['Muhasebe@Ornek.test', 'muhasebe@ornek.test', ''],
    vehiclePlates: ['34 abc 123', '34ABC123'],
    drivers: [{ name: 'deneme şoför', tckn: '10000000146' }, { name: 'Tekrar', tckn: '10000000146' }, { name: '', tckn: '' }],
    company: { email: 'info@ornek.test', mersisNo: '0123 4567 8901 2345' },
    integrator: { username: '', password: 'p@ss', corporateCode: 'abcde12345' },
  });
  assert.ok('settings' in ok);
  assert.deepEqual(ok.settings.notifyEmails, ['muhasebe@ornek.test']);
  assert.deepEqual(ok.settings.vehiclePlates, ['34ABC123']);
  assert.deepEqual(ok.settings.drivers, [{ name: 'DENEME ŞOFÖR', tckn: '10000000146' }]);
  assert.equal(ok.company.mersisNo, '0123456789012345');
  assert.equal(decryptSecret(ok.settings.usernameEnc), DEFAULT_WS_USER);
  assert.equal(decryptSecret(ok.settings.corporateCodeEnc), 'abcde12345');
  assert.equal(ok.settings.serviceUrl, null); // varsayılan adres saklanmaz

  const bad = (b: any) => { const r = parseInput(b); assert.ok('error' in r, JSON.stringify(b)); return r.error; };
  assert.match(bad({ notifyEmails: ['olmaz'] }), /e-posta/);
  assert.match(bad({ vehiclePlates: ['ABC'] }), /plaka/);
  assert.match(bad({ drivers: [{ name: 'A', tckn: '12345678901' }] }), /TC Kimlik/);
  assert.match(bad({ drivers: [{ name: '', tckn: '10000000146' }] }), /Şoför adı/);
  // Firma kodunda biçim kısıtı yok (farklı entegratörler): girildiği gibi, kenar boşlukları atılarak saklanır
  for (const code of ['OZKUL', 'Firma-Kodu 01']) {
    const r = parseInput({ integrator: { corporateCode: ` ${code} ` } });
    assert.ok('settings' in r);
    if ('settings' in r) assert.equal(decryptSecret(r.settings.corporateCodeEnc), code);
  }
  assert.match(bad({ integrator: { serviceUrl: 'http://duz.test' } }), /https/);
  assert.match(bad({ integrator: { seriesFatura: 'ABC', seriesArsiv: 'abc' } }), /farklı/);
  assert.match(bad({ company: { mersisNo: '123' } }), /Mersis/);
});

test('ekrana dönen ayar: şifre çözülür; kayıt yoksa varsayılanlar; bilgiler eksikse gönderim bilgisi yok', () => {
  const p = parseInput({ integrator: { password: 'abc', corporateCode: 'ABCDE12345' } });
  assert.ok('settings' in p);
  const v = toView(p.settings, { taxOffice: 'Deneme VD' });
  assert.equal(v.integrator.password, 'abc');
  assert.equal(v.integrator.configured, true);
  assert.equal(v.company.taxOffice, 'Deneme VD');
  assert.deepEqual(credentials(p.settings), { provider: 'n11faturam', username: DEFAULT_WS_USER, password: 'abc', corporateCode: 'ABCDE12345', serviceUrl: N11FATURAM_URL, despatchUrl: DESPATCH_URL_LIVE });

  const empty = toView(null, null);
  assert.equal(empty.integrator.username, DEFAULT_WS_USER);
  assert.equal(empty.integrator.configured, false);
  assert.equal(empty.invoiceEmailSubject, 'Elektronik faturanız');
  assert.equal(credentials(null), null);
});

test('SOAP zarfı kaçışlı; yanıt değeri ad alanı önekiyle de okunur', () => {
  const x = soapEnvelope('CheckCustomerTaxId', { Ticket: 'a<b&"c', TaxIdOrPersonalId: '1234567890' });
  assert.match(x, /<CheckCustomerTaxId xmlns="http:\/\/tempuri.org\/"><Ticket>a&lt;b&amp;&quot;c<\/Ticket><TaxIdOrPersonalId>1234567890<\/TaxIdOrPersonalId>/);
  const res = '<s:Envelope><s:Body><GetFormsAuthenticationTicketResponse xmlns="http://tempuri.org/"><GetFormsAuthenticationTicketResult>TICKET&amp;1</GetFormsAuthenticationTicketResult></GetFormsAuthenticationTicketResponse></s:Body></s:Envelope>';
  assert.equal(xmlValue(res, 'GetFormsAuthenticationTicketResult'), 'TICKET&1');
  assert.equal(xmlValue('<a:Alias>urn:mail:pk@x</a:Alias>', 'Alias'), 'urn:mail:pk@x');
  assert.equal(xmlValue('<Yok/>', 'Alias'), null);
});

test('servis adresleri: Test Modu test adreslerini seçer; özel adres saklanır, varsayılan saklanmaz', () => {
  assert.equal(invoiceServiceUrl({ testMode: true }), INVOICE_URL_TEST);
  assert.equal(invoiceServiceUrl({ testMode: false }), N11FATURAM_URL);
  assert.equal(invoiceServiceUrl({ testMode: true, invoiceTestUrl: 'https://ozel.test/a.asmx', serviceUrl: 'https://canli.test/b.asmx' }), 'https://ozel.test/a.asmx');
  assert.equal(invoiceServiceUrl({ testMode: false, invoiceTestUrl: 'https://ozel.test/a.asmx', serviceUrl: 'https://canli.test/b.asmx' }), 'https://canli.test/b.asmx');
  assert.equal(despatchServiceUrl({ testMode: true, despatchTestUrl: 'https://irs.test/t.asmx' }), 'https://irs.test/t.asmx');
  assert.equal(despatchServiceUrl({ testMode: false, despatchUrl: 'https://irs.test/c.asmx' }), 'https://irs.test/c.asmx');
  const r = parseInput({ integrator: { password: 'x', corporateCode: 'OZKUL', testMode: true, invoiceTestUrl: ' https://ozel.test/a.asmx ', despatchTestUrl: DESPATCH_URL_TEST, despatchUrl: '' } });
  assert.ok('settings' in r);
  if (!('settings' in r)) return;
  assert.equal(r.settings.invoiceTestUrl, 'https://ozel.test/a.asmx');
  assert.equal(r.settings.despatchTestUrl, null);
  assert.equal(r.settings.despatchUrl, null);
  assert.deepEqual(credentials(r.settings), { provider: 'n11faturam', username: DEFAULT_WS_USER, password: 'x', corporateCode: 'OZKUL', serviceUrl: 'https://ozel.test/a.asmx', despatchUrl: DESPATCH_URL_TEST });
  const v = toView(r.settings, null).integrator;
  assert.deepEqual([v.serviceUrl, v.invoiceTestUrl, v.despatchUrl, v.despatchTestUrl], [N11FATURAM_URL, 'https://ozel.test/a.asmx', DESPATCH_URL_LIVE, DESPATCH_URL_TEST]);
  const bad = parseInput({ integrator: { despatchTestUrl: 'http://duz.test' } });
  assert.ok('error' in bad && /e-İrsaliye test adresi/.test(bad.error));
});
