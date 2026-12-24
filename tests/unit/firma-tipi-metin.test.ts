// Beş firma tipiyle denemede bulunan hatalar: sevk fişinde beden sözü, rapor listesi.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { leftTexts } from '../../lib/dispatch-print-html';
import { REPORTS, reportsFor } from '../../lib/reports/registry';

test('siparişte kalan: numarada "39 no", harfli bedende yalnız beden', () => {
  assert.deepEqual(leftTexts([{ orderNo: 'S-1', qty: 5, unit: 'çift', sizes: { 40: 2, 39: 3 } }] as any), ['S-1: 5 çift (39 no: 3, 40 no: 2)']);
  assert.deepEqual(leftTexts([{ orderNo: 'S-2', qty: 6, unit: 'adet', sizes: { M: 4, S: 2 } }] as any), ['S-2: 6 adet (S: 2, M: 4)']);
});

test('rapor listesi: taban üreticisi ve hammaddecide aynen; yeni tiplerde "çift" yazmaz', () => {
  for (const t of ['SOLE_MANUFACTURER', 'MATERIAL_SUPPLIER']) assert.deepEqual(reportsFor(t, []), REPORTS);
  const trade = reportsFor('TRADE_SERVICE', ['fason', 'numune']);
  assert.deepEqual(trade.map(r => r.key).filter(k => k === 'samples' || k === 'material-usage'), []);
  const general = reportsFor('GENERAL_MANUFACTURER', []);
  assert.equal(general.length, REPORTS.length);
  assert.ok(![...trade, ...general].some(r => /çift/i.test(r.description)));
});
