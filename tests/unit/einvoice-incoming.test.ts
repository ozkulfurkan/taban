import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseIncoming } from '../../lib/einvoice/digitalplanet';
import { guessVatRate } from '../../lib/einvoice/incoming';

// Gelen e-fatura listesi ayrıştırma ve KDV oranı çıkarımı (tüm VKN ve unvanlar uydurma)

const block = (o: Record<string, string>) =>
  `<InvoiceInfoResult><ServiceResult>Successful</ServiceResult>${Object.entries(o).map(([k, v]) => `<${k}>${v}</${k}>`).join('')}</InvoiceInfoResult>`;

test('GetIncomingInvoicesByIssueDate yanıtı: alanlar, ad alanı öneki, base64 atlanır, eksik kayıt elenir', () => {
  const xml = `<soap:Envelope><soap:Body><GetIncomingInvoicesByIssueDateResponse><GetIncomingInvoicesByIssueDateResult>
    <ServiceResult>Successful</ServiceResult><Invoices>
    ${block({ UUID: 'ABC-1', InvoiceId: 'DNM2026000000001', ReturnValue: 'A'.repeat(400), Sendertaxid: '3333333330', Partyname: 'Deneme &amp; Ortak A.Ş.', Payableamount: '1200.00', TaxTotalAmount: '200', Issuedate: '2026-12-01T00:00:00', DocumentCurrency: 'TL', Profileid: 'TICARIFATURA', Invoicetypecode: 'SATIS' })}
    ${block({ UUID: 'abc-2', InvoiceId: 'ORN2026000000002', Sendertaxid: '12345678901', Partyname: 'Ali Deneme', Payableamount: '59,90', TaxTotalAmount: '9,98', Issuedate: '2026-12-02', DocumentCurrency: 'usd', Profileid: 'TEMELFATURA', Invoicetypecode: 'IADE' })}
    ${block({ UUID: 'eksik-no' })}
    </Invoices></GetIncomingInvoicesByIssueDateResult></GetIncomingInvoicesByIssueDateResponse></soap:Body></soap:Envelope>`;
  const list = parseIncoming(xml);
  assert.equal(list.length, 2);
  assert.deepEqual(list[0], {
    uuid: 'abc-1', documentNo: 'DNM2026000000001', issueDate: new Date('2026-12-01T00:00:00'),
    senderTaxId: '3333333330', senderName: 'Deneme & Ortak A.Ş.', currency: 'TRY', payable: 1200, taxTotal: 200,
    profile: 'TICARIFATURA', typeCode: 'SATIS',
  });
  assert.equal(list[1].currency, 'USD');
  assert.equal(list[1].payable, 59.9);
  assert.equal(list[1].taxTotal, 9.98);
  assert.equal(list[1].issueDate?.toISOString(), '2026-12-02T00:00:00.000Z');
  assert.equal(list[1].typeCode, 'IADE');
  // a: önekli
  const pref = parseIncoming(`<a:InvoiceInfoResult><a:UUID>x</a:UUID><a:InvoiceId>N1</a:InvoiceId><a:Payableamount>10</a:Payableamount></a:InvoiceInfoResult>`);
  assert.equal(pref[0]?.documentNo, 'N1');
  assert.deepEqual(parseIncoming('<Invoices/>'), []);
});

test('KDV oranı: standart oranlar bulunur, karışık/sıfır KDV 0', () => {
  assert.equal(guessVatRate(1200, 200), 20);
  assert.equal(guessVatRate(110, 10), 10);
  assert.equal(guessVatRate(101, 1), 1);
  assert.equal(guessVatRate(1180, 180), 18);
  assert.equal(guessVatRate(1000, 0), 0);
  assert.equal(guessVatRate(1150, 150), 0); // karışık oranlı (%15 görünür) fatura
  assert.equal(guessVatRate(0, 0), 0);
  assert.equal(guessVatRate(119.99, 20), 20); // kuruş yuvarlaması
});
