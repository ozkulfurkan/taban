import assert from 'node:assert/strict';
import { test } from 'node:test';
import { issueBody, pendingRows, shareMessage } from '../src/core/receipt-rows';

test('bekleyen satırlar: çek ve ödeme birlikte, en yeni üstte; dövizli ödeme asıl tutarıyla', () => {
  const rows = pendingRows({
    cekler: [{ id: 'c1', islemTarihi: '2026-12-01T10:00:00.000Z', vadesi: '2027-02-15T12:00:00.000Z', tutar: 1500, currency: 'TRY', seriNo: 'A1' }],
    payments: [
      { id: 'p1', date: '2026-12-05T10:00:00.000Z', amount: 100, currency: 'USD', method: 'Havale/EFT', notes: 'a | b', originalAmount: 4200, originalCurrency: 'TRY' },
      { id: 'p2', date: '2026-11-01T10:00:00.000Z', amount: 50, currency: 'TRY', method: 'Nakit', notes: null },
    ],
  });
  assert.deepEqual(rows.map(r => r.id), ['p1', 'c1', 'p2']);
  assert.equal(rows[0].amount, 4200);
  assert.equal(rows[0].currency, 'TRY');
  assert.equal(rows[0].sub, 'a · b');
  assert.equal(rows[1].title, 'Çek No A1');
  assert.match(rows[1].sub, /^vade 15\.02\.2027$/);
  assert.deepEqual(pendingRows(null), []);
});

test('makbuz isteği: müşteride tahsilat, tedarikçide tediye; çek ve ödeme ayrı', () => {
  const rows = pendingRows({
    cekler: [{ id: 'c1', islemTarihi: '2026-12-01', vadesi: '2027-01-01', tutar: 1, currency: 'TRY' }],
    payments: [{ id: 'p1', date: '2026-12-02', amount: 1, currency: 'TRY', method: 'Nakit' }],
  });
  assert.deepEqual(issueBody('customer', 'cu', rows), { type: 'TAHSILAT', customerId: 'cu', cekIds: ['c1'], paymentIds: ['p1'] });
  assert.deepEqual(issueBody('supplier', 'su', rows.filter(r => r.kind === 'payment')), { type: 'TEDIYE', supplierId: 'su', cekIds: [], paymentIds: ['p1'] });
});

test('paylaşım mesajı türe göre', () => {
  assert.equal(shareMessage({ no: 'TM-1', type: 'TAHSILAT' }, 'Ali', '10,00 TRY', 'https://x/makbuz/t'),
    'Sayın Ali, TM-1 numaralı tahsilat makbuzu (10,00 TRY) bu linkte: https://x/makbuz/t');
  assert.match(shareMessage({ no: 'TD-1', type: 'TEDIYE' }, 'B', '', 'u'), /tediye makbuzu bu linkte: u$/);
});
