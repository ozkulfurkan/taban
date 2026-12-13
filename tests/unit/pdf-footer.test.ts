// PDF / yazdırma alt yazısı: HTML şablonları ve jsPDF. Çalıştırma: npm run test:unit
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SOLECOST_FOOTER_ASCII, SOLECOST_FOOTER_TEXT, addJsPdfFooter, withFooter } from '../../lib/pdf-footer';
import { dispatchPrintHtml } from '../../lib/dispatch-print-html';
import { ordersHtml } from '../../lib/order-print';

const dispatch = {
  company: { name: 'Firma' }, customer: { name: 'Müşteri' }, no: 'SVK-1', date: '2026-12-01', currency: 'TRY',
  lines: [{ code: 'K1', name: 'Ürün', unit: 'çift', qty: 2, unitPrice: 10 }],
};

test('metin tek satır, ASCII karşılığı Türkçe karakter içermez', () => {
  assert.equal(SOLECOST_FOOTER_TEXT, 'Bu belge SoleCost ile hazırlandı · solecost.com');
  assert.doesNotMatch(SOLECOST_FOOTER_ASCII, /[^\x20-\x7e]/);
});

test('withFooter </body> öncesine ekler', () => {
  assert.match(withFooter('<html><body>x</body></html>'), /x<div class="sc-footer"[^>]*>Bu belge SoleCost ile hazırlandı · solecost\.com<\/div><\/body>/);
});

test('sevk fişi: tam fişte var, matbu formda yok', () => {
  assert.equal(dispatchPrintHtml(dispatch, { mode: 'full', copies: 2 }).split(SOLECOST_FOOTER_TEXT).length - 1, 2);
  assert.ok(!dispatchPrintHtml(dispatch, { mode: 'preprinted' }).includes(SOLECOST_FOOTER_TEXT));
});

test('sipariş föyü alt yazıyı içerir', () => {
  assert.ok(ordersHtml([], { title: 'Siparişler' }).includes(SOLECOST_FOOTER_TEXT));
});

test('jsPDF: her sayfaya ortalı yazar', () => {
  const calls: Array<[number, string, number, number]> = [];
  let page = 0;
  const doc = {
    getNumberOfPages: () => 3, setPage: (n: number) => { page = n; }, setFont: () => {}, setFontSize: () => {}, setTextColor: () => {},
    text: (t: string, x: number, y: number) => { calls.push([page, t, x, y]); },
    internal: { pageSize: { getWidth: () => 210, getHeight: () => 297 } },
  };
  addJsPdfFooter(doc);
  assert.deepEqual(calls, [1, 2, 3].map(p => [p, SOLECOST_FOOTER_ASCII, 105, 292]));
});
