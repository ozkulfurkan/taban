import assert from 'node:assert/strict';
import { test } from 'node:test';
import { availableActions, bulkBody, partyPaymentRows, singleCurrency, suggestedSupplierAmounts } from '../src/core/cek';

test('işlem kuralları sunucuyla aynı', () => {
  assert.deepEqual(availableActions([]), { bank: false, supplier: false, collect: false });
  assert.deepEqual(availableActions([{ durum: 'PORTFOY' }, { durum: 'PORTFOY' }]), { bank: true, supplier: true, collect: true });
  assert.deepEqual(availableActions([{ durum: 'PORTFOY' }, { durum: 'BANKAYA_VERILDI' }]), { bank: false, supplier: false, collect: true });
  assert.deepEqual(availableActions([{ durum: 'ODENDI' }]), { bank: false, supplier: false, collect: false });
  assert.deepEqual(availableActions([{ durum: 'TEDARIKCI_VERILDI' }, { durum: 'PORTFOY' }]), { bank: false, supplier: false, collect: false });
});

test('tahsilde tek döviz şartı', () => {
  assert.equal(singleCurrency([{ currency: 'TRY' }, { currency: 'TRY' }]), 'TRY');
  assert.equal(singleCurrency([{ currency: 'TRY' }, { currency: 'USD' }]), null);
});

test('tedarikçi dövizine çevirme: aynı döviz aynen, farklı döviz kurla, kur yoksa boş', () => {
  const rates = { usd: 35, eur: 38 };
  const r = suggestedSupplierAmounts([
    { id: 'a', tutar: 1000, currency: 'USD' },
    { id: 'b', tutar: 3500.555, currency: 'TRY' },
    { id: 'c', tutar: 100, currency: 'EUR' },
  ], 'TRY', rates);
  assert.deepEqual(r, { a: 35000, b: 3500.56, c: 3800 });
  assert.equal(suggestedSupplierAmounts([{ id: 'x', tutar: 10, currency: 'USD' }], 'TRY', {}).x, null);
  assert.equal(suggestedSupplierAmounts([{ id: 'y', tutar: 3500, currency: 'TRY' }], 'USD', rates).y, 100);
});

test('toplu işlem gövdeleri', () => {
  assert.deepEqual(bulkBody('bank', ['a', 'b'], { accountId: 'acc', date: '2026-11-19', note: '  ' }),
    { action: 'bank', ids: ['a', 'b'], date: '2026-11-19', note: undefined, accountId: 'acc' });
  assert.deepEqual(bulkBody('supplier', ['a'], { supplierId: 's', amounts: { a: 35000 } }),
    { action: 'supplier', ids: ['a'], date: undefined, note: undefined, supplierId: 's', items: [{ id: 'a', amount: 35000 }] });
});

test('cari Ödemeler: alınan çekler ödemelerle birlikte tarihe göre listelenir', () => {
  const rows = partyPaymentRows(
    [{ id: 'p1', date: '2026-11-10T09:00:00Z', amount: 500, method: 'Nakit', currency: 'TRY' }],
    [
      { id: 'c1', islemTarihi: '2026-11-20T09:00:00Z', vadesi: '2027-01-15T00:00:00Z', tutar: 1000, currency: 'TRY', seriNo: 'A1', bankasi: 'Örnek Bank', durum: 'PORTFOY' },
      { id: 'c2', islemTarihi: '2026-11-01T09:00:00Z', vadesi: '2027-02-01T00:00:00Z', tutar: 100, currency: 'USD', customerAmount: 3400, customerCurrency: 'TRY', durum: 'ODENDI' },
    ],
    'TRY', d => d.slice(0, 10),
  );
  assert.deepEqual(rows.map(r => r.id), ['cek-c1', 'p1', 'cek-c2']);
  assert.equal(rows[0].title, 'Çek · Örnek Bank');
  assert.equal(rows[0].subtitle, '2026-11-20 · Vade 2027-01-15 · No A1 · Portföyde');
  assert.equal(rows[0].amount, 1000);
  // Çapraz döviz: müşteri dövizindeki karşılık gösterilir, çek tutarı not olarak
  assert.equal(rows[2].amount, 3400);
  assert.equal(rows[2].currency, 'TRY');
  assert.equal(rows[2].note, '100 USD');
});
