// Raporlar (G-16): dönemler, birim normalleştirme, TCMB XML, en eskiden kapatma. Çalıştırma: npm run test:unit
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { presetRange, previousRange, defaultBucket, isDay } from '../../lib/reports/period';
import { normalizeUnit } from '../../lib/reports/units';
import { allocate } from '../../lib/reports/allocation';
import { parseTcmbXml, daysBetween } from '../../lib/exchange-rates';

const NOW = new Date('2026-11-29T10:00:00Z'); // Pazar

test('dönem önayarları İstanbul takvimine göre', () => {
  assert.deepEqual(presetRange('month', NOW), { from: '2026-11-01', to: '2026-11-29' });
  assert.deepEqual(presetRange('lastMonth', NOW), { from: '2026-10-01', to: '2026-10-31' });
  assert.deepEqual(presetRange('week', NOW), { from: '2026-11-23', to: '2026-11-29' }); // Pazartesi başlar
  assert.deepEqual(presetRange('quarter', NOW), { from: '2026-10-01', to: '2026-11-29' });
  assert.deepEqual(presetRange('lastYear', NOW), { from: '2025-01-01', to: '2025-12-31' });
  // UTC 22:30 = İstanbul ertesi gün
  assert.deepEqual(presetRange('today', new Date('2026-11-30T22:30:00Z')), { from: '2026-12-01', to: '2026-12-01' });
});

test('önceki eşit dönem ve trend gruplaması', () => {
  assert.deepEqual(previousRange('2026-11-01', '2026-11-30'), { from: '2026-10-02', to: '2026-10-31' });
  assert.deepEqual(previousRange('2026-03-01', '2026-03-01'), { from: '2026-02-28', to: '2026-02-28' });
  assert.equal(defaultBucket('2026-11-01', '2026-11-30'), 'day');
  assert.equal(defaultBucket('2026-07-01', '2026-09-30'), 'week');
  assert.equal(defaultBucket('2026-01-01', '2026-12-31'), 'month');
  assert.ok(isDay('2026-02-28')); assert.ok(!isDay('2026-2-28')); assert.ok(!isDay(undefined));
});

test('birimler: ton ve gram kg olur, diğerleri ayrı kalır', () => {
  assert.deepEqual(normalizeUnit('Ton'), { unit: 'kg', factor: 1000 });
  assert.deepEqual(normalizeUnit(' gr '), { unit: 'kg', factor: 0.001 });
  assert.deepEqual(normalizeUnit('Çift'), { unit: 'çift', factor: 1 });
  assert.deepEqual(normalizeUnit(''), { unit: null, factor: 1 });
});

test('TCMB XML: tarih ve döviz satış kurları', () => {
  const xml = `<Tarih_Date Tarih="27.11.2026" Date="11/27/2026">
    <Currency CrossOrder="0" Kod="USD" CurrencyCode="USD"><Unit>1</Unit><ForexBuying>38.4</ForexBuying><ForexSelling>38.5012</ForexSelling></Currency>
    <Currency CrossOrder="9" Kod="EUR" CurrencyCode="EUR"><Unit>1</Unit><ForexBuying>41.9</ForexBuying><ForexSelling>42.0101</ForexSelling></Currency></Tarih_Date>`;
  assert.deepEqual(parseTcmbXml(xml), { date: '2026-11-27', rates: { USD: 38.5012, EUR: 42.0101 } });
  assert.equal(parseTcmbXml('<html>404</html>'), null);
  assert.deepEqual(daysBetween('2026-11-28', '2026-12-01'), ['2026-11-28', '2026-11-29', '2026-11-30', '2026-12-01']);
});

test('ödeme durumu: en eski fatura önce kapanır; kısmi ödeme bekliyor, vadesi geçen gecikmiş', () => {
  const d = (s: string) => new Date(`${s}T12:00:00Z`);
  const docs = [
    { id: 'f1', partyId: 'm', date: d('2026-09-01'), dueDate: d('2026-10-01'), total: 100, isReturn: false },
    { id: 'f2', partyId: 'm', date: d('2026-10-01'), dueDate: d('2026-11-01'), total: 100, isReturn: false },
    { id: 'f3', partyId: 'm', date: d('2026-11-15'), dueDate: d('2026-12-15'), total: 100, isReturn: false },
    { id: 'i1', partyId: 'm', date: d('2026-10-05'), dueDate: null, total: 30, isReturn: true },
    { id: 'g1', partyId: 'n', date: d('2026-11-01'), dueDate: null, total: 50, isReturn: false },
  ];
  // m: 150 tahsilat + 30 iade = 180 → f1 kapanır, f2 kısmi (80/100) → gecikmiş, f3 bekliyor
  const s = allocate(docs, new Map([['m', 150], ['n', 60]]), d('2026-11-29'));
  assert.equal(s.get('f1'), 'paid');
  assert.equal(s.get('f2'), 'overdue');
  assert.equal(s.get('f3'), 'pending');
  assert.equal(s.get('i1'), 'paid');
  assert.equal(s.get('g1'), 'paid'); // avans fazlası
});
