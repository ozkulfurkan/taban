import test from 'node:test';
import assert from 'node:assert/strict';
import { baseNote, cleanEntered, packFields, packOf, shownLine, toBase } from '../../lib/pack';
import { addSizes, countDiff } from '../../lib/size-stock';
import { nextDay, recurringState } from '../../lib/recurring';
import { invoiceItemsPayload, lineFromInvoiceItem, lineNet, emptyLine } from '../../lib/document-lines';
import { copyInvoiceItems } from '../../lib/invoice-copy';
import { validateInvoiceInput } from '../../lib/invoice-input';

test('çevrim: koli adede çevrilir, tutar yazılan koli fiyatından gelir', () => {
  assert.deepEqual(toBase(2, 1200, { unit: 'koli', size: 12 }), { quantity: 24, unitPrice: 100 });
  const [item] = invoiceItemsPayload([emptyLine({ itemType: 'product', productId: 'p', description: 'Bant', quantity: '3', unitPrice: '100', pack: { unit: 'koli', size: 12 } })]) as any[];
  assert.equal(item.quantity, 36);
  assert.deepEqual(item.entered, { unit: 'koli', qty: 3, price: 100 });
  const v = validateInvoiceInput({ items: [item], vatRate: 0 }, {});
  assert.ok(v.ok && v.total === 300 && v.lines[0].total === 300 && v.lines[0].quantity === 36);
  const back = lineFromInvoiceItem({ ...item });
  assert.equal(back.quantity, '3');
  assert.deepEqual(back.pack, { unit: 'koli', size: 12 });
  assert.equal(lineNet(back), 300);
  assert.equal(shownLine({ ...item, unit: 'adet' }).unit, 'koli');
  assert.equal(baseNote(item, 'adet'), '= 36 adet');
});

test('çevrim: tutarsız ya da bozuk yazım yok sayılır, form doğrulanır', () => {
  assert.equal(cleanEntered({ unit: 'koli', qty: 2, price: 1 }, 24, 100), undefined);
  assert.equal(cleanEntered({ unit: 'xyz', qty: 2, price: 1200 }, 24, 100), undefined);
  assert.equal(cleanEntered('koli', 24, 100), undefined);
  assert.deepEqual(packFields({}, 'adet'), { ok: true, data: {} });
  assert.deepEqual(packFields({ packUnit: null }, 'adet'), { ok: true, data: { packUnit: null, packSize: null } });
  assert.deepEqual(packFields({ packUnit: 'Koli', packSize: '12' }, 'adet'), { ok: true, data: { packUnit: 'koli', packSize: 12 } });
  assert.equal(packFields({ packUnit: 'adet', packSize: 2 }, 'adet').ok, false);
  assert.equal(packFields({ packUnit: 'koli', packSize: 0 }, 'adet').ok, false);
  assert.equal(packOf({ unit: 'koli', packUnit: 'koli', packSize: 12 }), null);
});

test('kopyalanan koli satırı koli kalır, çevrilen fiyat koliye de yansır', () => {
  const src = [{ productId: 'p', description: 'Bant', quantity: 24, unitPrice: 10, entered: { unit: 'koli', qty: 2, price: 120 } }];
  const same = copyInvoiceItems(src, { from: 'TRY', to: 'TRY', rates: { usdToTry: 40, eurToTry: 50 } as any });
  assert.deepEqual(same.items[0].entered, { unit: 'koli', qty: 2, price: 120 });
  const sp = copyInvoiceItems(src, { from: 'TRY', to: 'TRY', rates: {} as any, special: { p: { unitPrice: 9, currency: 'TRY' } } });
  assert.equal(sp.items[0].entered?.price, 108);
});

test('beden sayımı: fark ve stok düzeltmesi', () => {
  assert.deepEqual(addSizes({ S: 5 }, { S: 2, M: 3 }, -1), { S: 3, M: -3 });
  assert.deepEqual(countDiff({ S: 3, M: -3 }, { S: 4, L: 2 }, 10), { sizes: { S: 1, M: 3, L: 2 }, delta: -4 });
  assert.deepEqual(countDiff({ S: 4 }, { S: 4 }, 4), { sizes: {}, delta: 0 });
});

test('tekrar günü: kısa ay, yıl sonu, durum', () => {
  assert.equal(nextDay('2027-01-31', 1, 31), '2027-02-28');
  assert.equal(nextDay('2027-02-28', 1, 31), '2027-03-31');
  assert.equal(nextDay('2028-01-30', 1, 30), '2028-02-29');
  assert.equal(nextDay('2026-12-15', 1, 15), '2027-01-15');
  assert.equal(nextDay('2026-11-30', 3, 30), '2027-02-28');
  assert.equal(recurringState({ active: true, nextDay: '2027-01-01' }, '2027-01-01'), 'due');
  assert.equal(recurringState({ active: true, nextDay: '2027-01-02' }, '2027-01-01'), 'waiting');
  assert.equal(recurringState({ active: false, nextDay: '2026-01-01' }, '2027-01-01'), 'paused');
  assert.equal(recurringState({ active: true, nextDay: '2027-02-01', endDay: '2027-01-31' }, '2027-03-01'), 'ended');
});
