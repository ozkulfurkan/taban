import test from 'node:test';
import assert from 'node:assert/strict';
import { buildCustomerRows, changePct, inTab, sortRows } from '../../lib/reports/customer-rows';

const l = (partyId: string, net: number, cost: number | null) => ({ partyId, partyName: partyId.toUpperCase(), net, cost });
const rows = buildCustomerRows(
  [l('a', 100, 60), l('a', 100, null), l('b', 50, null), l('c', -40, -20), l('d', 90, 100)],
  new Map([['a', { net: 200, docs: 2 }], ['b', { net: 50, docs: 1 }], ['c', { net: -40, docs: 0 }], ['d', { net: 90, docs: 1 }]]),
  new Map([['a', { name: 'A', net: 400, docs: 3 }], ['c', { name: 'C', net: 10, docs: 1 }], ['e', { name: 'E', net: 70, docs: 1 }]]),
  new Map([['a', '2026-05-01'], ['e', '2025-05-01']]),
);
const by = (id: string) => rows.find(r => r.id === id)!;
const tab = (k: 'all' | 'down' | 'lost') => rows.filter(r => inTab(r, k)).map(r => r.id).sort();

test('G-89: maliyeti bilinmeyen satış kâra katılmaz', () => {
  assert.deepEqual([by('a').net, by('a').unknown, by('a').profit, by('a').margin], [200, 100, 40, 40]);
  assert.deepEqual([by('b').profit, by('b').margin, by('b').unknown], [null, null, 50]);
  assert.equal(by('d').profit, -10);
  assert.deepEqual([by('c').net, by('c').profit, by('c').margin], [-40, -20, null], 'yalnız iade');
});
test('G-89: değişim; önceki dönem yoksa null', () => {
  assert.equal(by('a').change, -50); assert.equal(by('b').change, null); assert.equal(by('e').change, -100);
  assert.equal(changePct(10, 0), null); assert.equal(changePct(10, -5), null);
});
test('G-89: azalan ve bırakan ayrı listelerdedir', () => {
  assert.deepEqual(tab('down'), ['a']);
  assert.deepEqual(tab('lost'), ['c', 'e']);
  assert.deepEqual(tab('all'), ['a', 'b', 'c', 'd']);
});
test('G-89: sıralama; kârı bilinmeyen sona', () => {
  assert.deepEqual(sortRows(rows, 'profit').map(r => r.id), ['a', 'd', 'c', 'b', 'e']);
  assert.deepEqual(sortRows(rows, 'change').map(r => r.id)[0], 'a');
  assert.deepEqual(sortRows(rows, 'net').map(r => r.id), ['a', 'd', 'b', 'e', 'c']);
});
