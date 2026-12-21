import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  cekLine, parsePaymentNotes, paymentLine, receiptHtml, receiptPrefix, receiptSentence, receiptTotals, returnSide,
  toReceiptDoc, type ReceiptDoc,
} from '../../lib/receipt-doc';

const cek = {
  islemTarihi: '2026-12-01T10:00:00.000Z', vadesi: '2027-02-15T12:00:00.000Z', tutar: 1500.5, currency: 'TRY',
  seriNo: 'A123', bankasi: 'Ziraat / Merter', cekSahibi: 'Keşideci A.Ş.', borclu: 'Getiren Ltd',
};

test('makbuz numarası öneki türe ve yıla göre', () => {
  assert.equal(receiptPrefix('TAHSILAT', 2026), 'TM-2026-');
  assert.equal(receiptPrefix('TEDIYE', 2027), 'TD-2027-');
  assert.equal(receiptPrefix('CEK_IADE', 2026), 'CI-2026-');
});

test('çek satırı: keşideci çek sahibidir, vade ve banka taşınır', () => {
  const l = cekLine(cek);
  assert.equal(l.method, 'Çek');
  assert.equal(l.drawer, 'Keşideci A.Ş.');
  assert.equal(l.cekNo, 'A123');
  assert.equal(l.bank, 'Ziraat / Merter');
  assert.equal(l.amount, 1500.5);
  assert.equal(l.dueDate, '2027-02-15T12:00:00.000Z');
  assert.equal(cekLine({ ...cek, cekSahibi: null }).drawer, 'Getiren Ltd');
});

test('ödeme notundaki çek alanları ayrılır', () => {
  const p = parsePaymentNotes('Çek No: 77 | Banka: İş | Vade: 05.03.2027 | Sahibi: Ali Veli | kısmi ödeme');
  assert.equal(p.cekNo, '77');
  assert.equal(p.bank, 'İş');
  assert.equal(p.dueDate, '2027-03-05T12:00:00.000Z');
  assert.equal(p.drawer, 'Ali Veli');
  assert.deepEqual(p.rest, ['kısmi ödeme']);
});

test('ödeme satırı: nakit, notlu çek, bağlı çek ve dövizli ödeme', () => {
  const nakit = paymentLine({ date: '2026-12-02T09:00:00.000Z', amount: 250, currency: 'TRY', method: 'Nakit', notes: 'kasa' });
  assert.equal(nakit.method, 'Nakit');
  assert.equal(nakit.note, 'kasa');
  assert.equal(nakit.cekNo, undefined);

  const notlu = paymentLine({ date: '2026-12-02T09:00:00.000Z', amount: 900, currency: 'TRY', method: 'Çek', notes: 'Çek No: 9 | Banka: Akbank | Vade: 01.01.2027' });
  assert.equal(notlu.cekNo, '9');
  assert.equal(notlu.bank, 'Akbank');

  const bagli = paymentLine({ date: '2026-12-03T09:00:00.000Z', amount: 50, currency: 'USD', method: 'Çek', originalAmount: 1500.5, originalCurrency: 'TRY' }, cek);
  assert.equal(bagli.cekNo, 'A123');
  assert.equal(bagli.amount, 1500.5, 'çekin asıl tutarı yazılır');
  assert.equal(bagli.currency, 'TRY');
  assert.equal(bagli.date, '2026-12-03T09:00:00.000Z', 'tarih ödeme tarihidir');
});

test('toplamlar döviz bazında ayrı', () => {
  assert.deepEqual(receiptTotals([
    { amount: 100.1, currency: 'TRY' }, { amount: 200.2, currency: 'TRY' }, { amount: 50, currency: 'USD' },
  ]), [{ currency: 'TRY', amount: 300.3 }, { currency: 'USD', amount: 50 }]);
});

test('iade yönü: müşteri çeki müşteriye, tedarikçideki ve kendi çekimiz tedarikçiden', () => {
  assert.equal(returnSide({ durum: 'PORTFOY', customerId: 'c', supplierId: null }), 'customer');
  assert.equal(returnSide({ durum: 'KARSILIKS', customerId: 'c', supplierId: null }), 'customer');
  assert.equal(returnSide({ durum: 'TEDARIKCI_VERILDI', customerId: 'c', supplierId: 's' }), 'supplier');
  assert.equal(returnSide({ durum: 'PORTFOY', customerId: null, supplierId: 's' }), 'supplier');
  assert.equal(returnSide({ durum: 'BANKAYA_VERILDI', customerId: 'c', supplierId: null }), null);
  assert.equal(returnSide({ durum: 'ODENDI', customerId: 'c', supplierId: null }), null);
  assert.equal(returnSide({ durum: 'IADE', customerId: 'c', supplierId: null }), null);
});

const doc: ReceiptDoc = {
  type: 'TAHSILAT', no: 'TM-2026-000001', date: '2026-12-05T10:00:00.000Z',
  party: { name: 'Müşteri <A>', taxId: '1234567890', taxOffice: 'Merter', address: 'İstanbul' },
  issuer: { name: 'Firma Ltd', taxId: '9876543210', taxOffice: 'Güngören', address: 'Merter / İstanbul', mersisNo: '0123' },
  lines: [cekLine(cek), { method: 'Nakit', date: '2026-12-05T10:00:00.000Z', amount: 499.5, currency: 'TRY' }],
  createdByName: 'Ayşe',
};

test('çıktı: iki nüsha, numara, toplam yazıyla, imza alanları, kaçışlı metin', () => {
  const html = receiptHtml(doc);
  assert.equal((html.match(/<section class="copy/g) || []).length, 2);
  assert.doesNotMatch(html, /ASIL|SURET|copytag/);
  assert.doesNotMatch(html, /SoleCost/);
  assert.doesNotMatch(html, /<footer|Düzenleyen|class="cut"/);
  assert.match(html, /\.copy \+ \.copy \{[^}]*break-before: page/);
  assert.doesNotMatch(html, /\.copy \{[^}]*min-height|page-break-after/);
  assert.equal((html.match(/TM-2026-000001/g) || []).length >= 3, true);
  assert.match(html, /TAHSİLAT MAKBUZU/);
  assert.match(html, /YALNIZ İkiBinTL\./);
  assert.match(html, /2\.000,00 TRY/);
  assert.match(html, /TESLİM EDEN/);
  assert.match(html, /TESLİM ALAN/);
  assert.match(html, /Müşteri &lt;A&gt;/);
  assert.doesNotMatch(html, /Müşteri <A>/);
  assert.match(html, /VKN: 9876543210/);
  assert.match(html, /MERSİS: 0123/);
  assert.match(html, /Keşideci A\.Ş\./);
  assert.doesNotMatch(html, /class="void"/);
});

test('çıktı: iptal edilen makbuzda İPTAL damgası ve neden', () => {
  const html = receiptHtml({ ...doc, cancelledAt: '2026-12-06T10:00:00.000Z', cancelReason: 'yanlış cari' });
  assert.equal((html.match(/class="void">İPTAL</g) || []).length, 2);
  assert.match(html, /yanlış cari/);
});

test('cümle: türe ve iade yönüne göre; ünvana ek getirilmez', () => {
  assert.match(receiptSentence(doc), /Müşteri <A> hesabına tahsil edilmiştir/);
  assert.match(receiptSentence({ ...doc, type: 'TEDIYE' }), /hesabına ödenmiştir/);
  assert.match(receiptSentence({ ...doc, type: 'CEK_IADE', direction: 'customer' }), /hesabından daha önce alınan.*iade edilmiştir/);
  assert.match(receiptSentence({ ...doc, type: 'CEK_IADE', direction: 'supplier' }), /hesabına daha önce verilen.*geri alınmıştır/);
});

test('teslim eden / alan: tahsilatta müşteri teslim eder, tediyede firma', () => {
  const t = receiptHtml(doc);
  assert.match(t, /TESLİM EDEN<\/b><br>Müşteri &lt;A&gt;/);
  const d = receiptHtml({ ...doc, type: 'TEDIYE' });
  assert.match(d, /TESLİM EDEN<\/b><br>Firma Ltd/);
});

test('her nüsha ayrı sayfada: satır sayısından bağımsız', () => {
  const lines = (n: number) => Array.from({ length: n }, () => cekLine(cek));
  for (const d of [doc, { ...doc, lines: lines(1) }, { ...doc, lines: lines(8), notes: 'açıklama' }]) {
    const html = receiptHtml(d);
    assert.equal((html.match(/<section class="copy/g) || []).length, 2);
    assert.match(html, /\.copy \+ \.copy \{[^}]*break-before: page/);
    assert.doesNotMatch(html, /\.copy \{[^}]*min-height|page-break-after|height: 132mm|class="cut"/);
  }
});

test('veritabanı satırından belge: tedarikçili çek iadesi tedarikçi yönündedir', () => {
  const d = toReceiptDoc({ type: 'CEK_IADE', no: 'CI-2026-000001', date: new Date(), supplierId: 's1', party: doc.party, issuer: doc.issuer, lines: doc.lines });
  assert.equal(d.direction, 'supplier');
  assert.equal(toReceiptDoc({ ...d, supplierId: null, party: doc.party, issuer: doc.issuer, lines: doc.lines }).direction, 'customer');
});

test('tüm satırlar çekse Tür sütunu basılmaz; karışıkta basılır', () => {
  const onlyCek = receiptHtml({ ...doc, lines: [cekLine(cek), cekLine(cek)] });
  assert.doesNotMatch(onlyCek, /<th>Tür<\/th>/);
  assert.match(onlyCek, /<td colspan="4">TOPLAM/);
  const mixed = receiptHtml({ ...doc, lines: [cekLine(cek), paymentLine({ date: '2026-12-02T09:00:00.000Z', amount: 5, currency: 'TRY', method: 'Nakit' })] });
  assert.match(mixed, /<th>Tür<\/th>/);
  assert.match(mixed, /<td colspan="5">TOPLAM/);
  const cash = receiptHtml({ ...doc, lines: [paymentLine({ date: '2026-12-02T09:00:00.000Z', amount: 5, currency: 'TRY', method: 'Nakit' })] });
  assert.match(cash, /<th>Tür<\/th>/);
  assert.match(cash, /<td colspan="3">TOPLAM/);
});

test('devam sayfası: tablo başlığında belge no tekrarlanır, altta sayfa numarası', () => {
  const html = receiptHtml(doc);
  assert.match(html, /<thead><tr class="cont"><th colspan="\d">TAHSİLAT MAKBUZU · Belge No TM-2026-000001<\/th><\/tr>/);
  assert.match(html, /thead \{ display: table-header-group; \}/);
  assert.match(html, /@bottom-right \{ content: "TM-2026-000001 · Sayfa " counter\(page\) " \/ " counter\(pages\)/);
  const odd = receiptHtml({ ...doc, no: 'X"};a{' });
  assert.match(odd, /content: "Xa · Sayfa "/);
});
