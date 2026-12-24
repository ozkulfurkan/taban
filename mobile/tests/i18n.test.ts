import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { EN, agoIn, diffIn, qtyIn, translate } from '../src/core/i18n-core';
import { HOME_GROUPS } from '../src/core/home-tiles';
import { PORTAL_FILTERS, REQUEST_LABEL, sourceLabel } from '../src/core/portal-orders';
import { ORDER_STATUS_LABEL, orderSteps } from '../../lib/order-status';

const files = (d: string): string[] => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => (e.isDirectory() ? files(path.join(d, e.name)) : /\.tsx?$/.test(e.name) ? [path.join(d, e.name)] : []));

test('ekranlarda çevrilen her metnin İngilizcesi var', () => {
  const missing: string[] = [];
  for (const f of files(path.join(__dirname, '../src'))) {
    const src = fs.readFileSync(f, 'utf8');
    if (!src.includes('useT')) continue;
    for (const m of src.matchAll(/\b(?:t|say)\((?:pair \? )?'((?:[^'\\]|\\.)*)'(?: : '((?:[^'\\]|\\.)*)')?/g)) {
      for (const k of [m[1], m[2]]) if (k && !(k.replace(/\\'/g, "'") in EN)) missing.push(`${path.basename(f)}: ${k}`);
    }
  }
  assert.deepEqual(missing, []);
});

test('listelerden gelen adlar da çevrilir', () => {
  const labels = [...HOME_GROUPS.flatMap(g => [g.title, ...g.tiles.map(x => x.label)]), ...PORTAL_FILTERS.map(f => f.label), ...Object.values(REQUEST_LABEL),
    ...(['portal', 'network', 'firm'] as const).map(source => sourceLabel({ source })), ...Object.values(ORDER_STATUS_LABEL),
    ...['SOLE_MANUFACTURER', 'SHOE_MANUFACTURER', 'MATERIAL_SUPPLIER', 'TRADE_SERVICE'].flatMap(k => orderSteps('çift', k).map(s => s.label))];
  assert.deepEqual(labels.filter(l => !(l in EN)), []);
});

test('yer tutucu sayısı iki dilde aynı', () => {
  const vars = (s: string) => [...new Set(s.match(/\{\w+\}/g) ?? [])].sort().join();
  assert.deepEqual(Object.entries(EN).filter(([k, v]) => vars(k) !== vars(v)).map(([k]) => k), []);
});

test('çeviri ve miktar', () => {
  assert.equal(translate('en', 'Merhaba, {name}', { name: 'Ada' }), 'Hello, Ada');
  assert.equal(translate('tr', 'Merhaba, {name}', { name: 'Ada' }), 'Merhaba, Ada');
  assert.equal(translate('en', 'Sözlükte yok'), 'Sözlükte yok');
  assert.equal(qtyIn('en', 1250.5, 'kg'), '1,250.5 kg');
  assert.equal(qtyIn('en', 36, 'çift'), '36 pairs');
  assert.equal(qtyIn('tr', 1250, null), '1.250 çift');
  assert.equal(diffIn('en', '−1.024 çift (%66,7)', 'çift'), '−1,024 pairs (66.7%)');
  assert.equal(agoIn('en', '5 dk'), '5 min');
});
