import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildRows, chosenRows, dispatchBadge, dispatchBody, leftAfter, num, qtySummary, rowTotals, sizeAll, sizesLine, tooMuch, withSizes, type OpenLines } from '../src/core/dispatch';

// Sahte veri: iki sipariş, biri numaralı (çift), biri kg
const data: Pick<OpenLines, 'orders'> = {
  orders: [
    { orderId: 'o1', orderNo: 'SIP-1', status: 'READY_FOR_SHIPMENT', invoiced: false, lines: [
      { orderLineIndex: 0, productId: 'p1', code: 'T-1', name: 'Taban', unit: 'çift', ordered: 60, remaining: 40, color: 'Siyah',
        price: { unitPrice: 12.5, source: 'list', converted: false, originalCurrency: 'TRY' }, sizes: { '38': 20, '39': 20 } },
    ] },
    { orderId: 'o2', orderNo: 'SIP-2', status: 'IN_PRODUCTION', invoiced: false, lines: [
      { orderLineIndex: 0, productId: 'p2', code: 'H-1', name: 'Hammadde', unit: 'kg', ordered: 10, remaining: 7.5, price: null, sizes: null },
    ] },
  ],
};

test('satırlar: sevke hazır işaretli, numaralı kalemde boş kutu = 0', () => {
  const rows = buildRows(data);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].on, true);
  assert.equal(rows[1].on, false);
  assert.equal(rows[0].qty, '0');
  assert.equal(rows[0].price, '12,5');
  assert.equal(rows[1].qty, '7,5');
  assert.equal(chosenRows(rows).length, 0, 'numaraya bir şey yazılmadan gönderilmez');
});

test('siparişten gelindi: yalnız o sipariş işaretli', () => {
  const rows = buildRows(data, { only: 'o2' });
  assert.deepEqual(rows.map(r => r.on), [false, true]);
});

test('Kalanın hepsi, toplam, kalan ve gövde', () => {
  let rows = buildRows(data);
  rows = rows.map(r => (r.sizes ? withSizes(r, sizeAll(r.sizes)) : r));
  assert.equal(rows[0].qty, '40');
  rows = rows.map(r => (r.sizes ? withSizes(r, { '38': '10', '39': '' }) : r));
  assert.equal(rows[0].qty, '10');
  assert.equal(qtySummary(rows), '10 çift');
  assert.deepEqual(leftAfter(rows), { qty: 30, unit: 'çift' });
  const t = rowTotals(rows, 20);
  assert.equal(t.subtotal, 125);
  assert.equal(t.total, 150);
  const body = dispatchBody({ customerId: 'c1', rows, canPrice: true, post: true,
    form: { date: '2026-12-13', carrier: '', vehiclePlate: '34 TST 001', driverName: '', driverTckn: '', notes: '', vatRate: '20' } });
  assert.equal(body.lines.length, 1);
  assert.deepEqual(body.lines[0].sizes, { '38': 10, '39': 0 });
  assert.equal(body.lines[0].unitPrice, 12.5);
  assert.equal(body.post, true);
  // Fiyat yetkisi yoksa fiyat ve cari gönderilmez
  const nak = dispatchBody({ customerId: 'c1', rows, canPrice: false, post: true, form: { date: '', carrier: '', vehiclePlate: '', driverName: '', driverTckn: '', notes: '', vatRate: '0' } });
  assert.equal(nak.lines[0].unitPrice, undefined);
  assert.equal(nak.post, false);
});

test('çok fazla yazılan numara uyarı verir', () => {
  const rows = buildRows(data).map(r => (r.sizes ? withSizes(r, { '38': '200' }) : r));
  assert.equal(tooMuch(rows), true);
});

test('düzenleme: fişteki miktar ve siparişsiz kalem', () => {
  const rows = buildRows(data, { saved: [
    { orderId: 'o1', orderLineIndex: 0, name: 'Taban', qty: 15, unitPrice: 11, sizes: { '38': 15 } },
    { productId: 'p9', name: 'Kutu', unit: 'adet', qty: 3, unitPrice: null },
  ] });
  assert.equal(rows.length, 3);
  assert.equal(rows[0].on, true);
  assert.equal(rows[0].qty, '15');
  assert.equal(rows[0].price, '11');
  assert.equal(rows[1].on, false);
  assert.equal(rows[2].name, 'Kutu');
});

test('yardımcılar', () => {
  assert.equal(num('1.250,5'), 1250.5);
  assert.equal(num('1250.5'), 1250.5);
  assert.equal(sizesLine({ '40': 2, '38': 1, '39': 0 }), '38: 1, 40: 2');
  assert.equal(dispatchBadge({ status: 'POSTED', invoice: { id: 'i', invoiceNo: 'S-1' }, missingPrice: false }).label, 'Cariye işlendi');
  assert.equal(dispatchBadge({ status: 'DRAFT', invoice: null, missingPrice: true }).label, 'Fiyat bekliyor');
});
