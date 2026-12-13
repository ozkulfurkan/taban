// G-27 PR-4: termin uyarısı (Türkiye günü) ve sevk fişinde toplam / kalan. Çalıştırma: npm run test:unit
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dueState } from '../../lib/order-due';
import { dispatchPrintHtml, leftTexts, qtyTotalText } from '../../lib/dispatch-print-html';

// 2 Aralık 2026, Türkiye saatiyle 23:30 (UTC 20:30)
const now = new Date('2026-12-02T20:30:00Z');

test('termin: gecikti / bugün / 2 gün içinde / yok (Türkiye günü)', () => {
  assert.equal(dueState('2026-12-01T21:00:00Z', now), 'today');     // TR 2 Aralık 00:00
  assert.equal(dueState('2026-12-01T20:59:00Z', now), 'overdue');   // TR 1 Aralık 23:59
  assert.equal(dueState('2026-12-02T21:00:00Z', now), 'soon');      // TR 3 Aralık
  assert.equal(dueState('2026-12-03T21:00:00Z', now), 'soon');      // TR 4 Aralık
  assert.equal(dueState('2026-12-04T21:00:00Z', now), null);        // TR 5 Aralık
  assert.equal(dueState(null, now), null);
  assert.equal(dueState('bozuk', now), null);
});

test('fiş toplamı birim birim yazılır', () => {
  assert.equal(qtyTotalText([{ name: 'A', unit: 'çift', qty: 20 }, { name: 'B', unit: 'çift', qty: 20 }]), '40 çift');
  assert.match(qtyTotalText([{ name: 'A', unit: 'çift', qty: 20 }, { name: 'G', unit: 'kg', qty: 12.5 }]), /^20 çift \+ 12,5 kg$/);
});

test('siparişte kalan satırı: numaralar, tamamlandı, kapatıldı', () => {
  assert.deepEqual(leftTexts([
    { orderNo: 'S-1', qty: 20, unit: 'çift', sizes: { '40': 10, '39': 10 } },
    { orderNo: 'S-2', qty: 0, unit: 'çift' },
    { orderNo: 'S-3', qty: 5, unit: 'çift', closed: true },
  ]), ['S-1: 20 çift (39 no: 10, 40 no: 10)', 'S-2: sipariş tamamlandı', 'S-3: kalan kapatıldı']);
  assert.deepEqual(leftTexts(undefined), []);
});

test('fişte büyük toplam basılır; kalan yalnız seçilirse, metin kaçışlı', () => {
  const input = {
    company: { name: 'Firma' }, customer: { name: '<Ahmet>' }, no: 'SVK-1', date: '2026-12-02',
    lines: [{ name: 'Taban', unit: 'çift', qty: 40, sizes: { '38': 20, '39': 20 } }],
    left: [{ orderNo: 'S-1', qty: 20, unit: 'çift', sizes: { '40': 20 } }],
  };
  const plain = dispatchPrintHtml(input, null);
  assert.match(plain, /TOPLAM: 40 çift/);
  assert.doesNotMatch(plain, /Siparişte kalan/);
  const html = dispatchPrintHtml(input, { showLeft: true });
  assert.match(html, /Siparişte kalan: S-1: 20 çift \(40 no: 20\)/);
  assert.match(html, /&lt;Ahmet&gt;/);
});
