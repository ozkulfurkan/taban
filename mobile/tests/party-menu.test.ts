import assert from 'node:assert/strict';
import { test } from 'node:test';
import { partyMainActions, partyMenu, type PartyAccess } from '../src/core/party-menu';

const base: PartyAccess = { kind: 'customer', id: 'x1', canWrite: true, canDelete: true, seesSamples: true };
const main = (a: Partial<PartyAccess> = {}) => partyMainActions({ ...base, ...a }).map(i => i.id);
const menu = (a: Partial<PartyAccess> = {}) => partyMenu({ ...base, ...a }).flatMap(g => g.items.map(i => i.id));

test('müşteri: dört ana düğme, gerisi menüde', () => {
  assert.deepEqual(main(), ['payment', 'doc', 'cek', 'statement']);
  assert.deepEqual(menu(), ['order', 'credit', 'debit', 'proformas', 'receipts', 'samples', 'link', 'portal', 'edit', 'delete']);
});

test('tedarikçi: bağlıysa sipariş verilir; müşteriye özel satırlar çıkmaz', () => {
  assert.deepEqual(main({ kind: 'supplier' }), ['payment', 'doc', 'statement']);
  const a = { kind: 'supplier' as const, orderLink: { id: 'l1', name: 'Örnek & Kimya' }, counterLinkId: 'l1' };
  assert.deepEqual(main(a), ['payment', 'doc', 'network-order', 'statement']);
  assert.equal(partyMainActions({ ...base, ...a })[2].href, '/siparis/ver?linkId=l1&name=%C3%96rnek%20%26%20Kimya');
  assert.deepEqual(menu(a), ['credit', 'debit', 'receipts', 'counter', 'link', 'edit', 'delete']);
});

test('görüntüleyici: yalnız ekstre; menüde yazma işlemi ve boş grup yok', () => {
  const v = { canWrite: false, canDelete: false, seesSamples: false };
  assert.deepEqual(main(v), ['statement']);
  assert.deepEqual(menu(v), ['proformas', 'receipts', 'link']);
  assert.deepEqual(partyMenu({ ...base, ...v }).map(g => g.title), ['Belgeler', 'Paylaş']);
});

test('düzenleyici silemez', () => {
  assert.ok(!menu({ canDelete: false }).includes('delete'));
});

test('hiçbir işlem iki yerde birden görünmez', () => {
  const all = [...main({ counterLinkId: 'l' }), ...menu({ counterLinkId: 'l' })];
  assert.equal(new Set(all).size, all.length);
});
