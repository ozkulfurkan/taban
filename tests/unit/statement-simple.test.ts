import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildCustomerRows, buildSupplierRows } from '../../lib/statement-rows';
import { balanceNote, simpleSections } from '../../lib/statement-simple';

const d = (s: string) => `${s}T10:00:00.000Z`;

test('devreden bakiye ilk satır olur, toplam ve son bakiye tutar', () => {
  const r = buildCustomerRows({ opening: 250, openingDate: d('2026-01-01'), invoices: [{ id: 'i', date: d('2026-02-01'), total: 100, items: [] }] });
  assert.deepEqual(r.rows.map(x => [x.hareket, x.bakiye]), [['Devreden bakiye', 250], ['Satış', 350]]);
  assert.equal(r.totalBorc - r.totalAlacak, r.lastBalance);
  assert.equal(r.lastBalance, 350);
});

test('eksi devir alacak tarafına yazılır; aralıkta hareket olmasa da bakiye görünür', () => {
  const r = buildSupplierRows({ opening: -40, openingDate: d('2026-01-01'), purchases: [], payments: [] });
  assert.equal(r.rows.length, 1);
  assert.deepEqual([r.totalBorc, r.totalAlacak, r.lastBalance], [0, 40, -40]);
});

test('önce hareket yoksa (ya da eski sunucu yanıtında) devir satırı çıkmaz', () => {
  assert.equal(buildCustomerRows({ opening: 0, invoices: [] }).rows.length, 0);
  assert.equal(buildCustomerRows({ invoices: [] }).rows.length, 0);
});

test('sade görünüm: her kayıt tek bölümde, en yeni üstte, asıl ödenen döviz', () => {
  const s = simpleSections({
    kind: 'customer', party: { currency: 'USD' },
    invoices: [
      { id: 'f0', date: d('2026-01-01'), invoiceNo: 'A', total: 120, totals: [{ key: 'total', label: 'Genel toplam', amount: 120 }], items: [{ description: 'Taban', quantity: 2, unitPrice: 50, total: 100 }] },
      { id: 'f1', date: d('2026-01-05'), invoiceNo: 'B', total: 10, items: [] },
      { id: 'f2', date: d('2026-01-06'), invoiceNo: 'R', total: -5, isReturn: true, items: [] },
    ],
    payments: [
      { id: 'p0', date: d('2026-01-07'), amount: 30, method: 'Kredi Kartı', originalAmount: 1200, originalCurrency: 'TRY' },
      { id: 'p1', date: d('2026-01-08'), amount: 7, method: 'Nakit', originalAmount: 7, originalCurrency: 'USD' },
      { id: 'p2', date: d('2026-01-09'), amount: 3, method: 'Alacak Fişi', notes: 'kur farkı' },
    ],
    cekler: [{ id: 'c0', islemTarihi: d('2026-01-10'), vadesi: d('2026-03-01'), tutar: 4000, currency: 'TRY', customerAmount: 100, seriNo: 'S1' }],
  });
  assert.deepEqual(s.map(x => [x.key, x.entries.length]), [['sales', 2], ['returns', 1], ['payments', 3], ['other', 1]]);
  assert.deepEqual(s[0].entries.map(e => e.label), ['B', 'A']);
  assert.equal(s[0].entries[1].items.length, 1);
  assert.equal(s[1].entries[0].amount, 5);
  const [cek, nakit, kart] = s[2].entries;
  assert.deepEqual([cek.amount, cek.currency, cek.counted, cek.note], [4000, 'TRY', 100, d('2026-03-01')]);
  assert.deepEqual([nakit.amount, nakit.currency, nakit.counted], [7, 'USD', undefined]);
  assert.deepEqual([kart.label, kart.amount, kart.currency, kart.counted], ['Kredi Kartı', 1200, 'TRY', 30]);
  assert.equal(s[3].entries[0].minus, true);
});

test('hareketsiz cari: boş satış ve ödeme bölümü; iade ve diğer görünmez', () => {
  assert.deepEqual(simpleSections({ kind: 'supplier', party: { currency: 'TRY' } }).map(s => s.title), ['Önceki alışlar', 'Önceki ödemeler']);
});

test('bakiye notu linki açan kişinin gözünden', () => {
  assert.equal(balanceNote('customer', 5), 'Firmaya borcunuz');
  assert.equal(balanceNote('customer', -5), 'Firmadan alacağınız');
  assert.equal(balanceNote('supplier', 5), 'Firmadan alacağınız');
  assert.equal(balanceNote('supplier', -5), 'Firmaya borcunuz');
  assert.equal(balanceNote('customer', 0), 'Hesap kapalı');
});
