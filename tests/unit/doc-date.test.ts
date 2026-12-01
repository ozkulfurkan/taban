// G-20: belge tarihi saatle kaydedilir (00:00'a düşmez). Çalıştırma: npm run test:unit
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { keepTimeOfDay, parseDocDate, toDateInputValue } from '../../lib/time';

const NOW = new Date('2026-12-01T11:42:10.000Z'); // İstanbul 14:42:10

test('bugünün günü: şu an', () => {
  assert.equal(parseDocDate('2026-12-01', NOW)!.toISOString(), '2026-12-01T11:42:10.000Z');
});

test('geçmiş gün: o gün + şu anki İstanbul saati, gün değişmez', () => {
  const d = parseDocDate('2026-11-15', NOW)!;
  assert.equal(d.toISOString(), '2026-11-15T11:42:10.000Z');
  assert.equal(toDateInputValue(d), '2026-11-15');
});

test('gece yarısına yakın saat: İstanbul günü korunur', () => {
  const late = new Date('2026-12-01T20:59:00.000Z'); // İstanbul 23:59
  const d = parseDocDate('2026-11-30', late)!;
  assert.equal(toDateInputValue(d), '2026-11-30');
  const early = new Date('2026-11-30T21:05:00.000Z'); // İstanbul 1 Aralık 00:05
  assert.equal(toDateInputValue(parseDocDate('2026-12-01', early)!), '2026-12-01');
});

test('boş değer şu an; saatli değer aynen; geçersiz null', () => {
  assert.equal(parseDocDate(undefined, NOW)!.toISOString(), NOW.toISOString());
  assert.equal(parseDocDate('2026-11-20T09:30', NOW)!.toISOString(), '2026-11-20T06:30:00.000Z');
  assert.equal(parseDocDate('2026-02-30', NOW), null);
});

test('düzenlemede gün değişince eski saat korunur', () => {
  const original = new Date('2026-11-10T07:15:00.000Z'); // İstanbul 10:15
  const d = keepTimeOfDay('2026-11-12', original)!;
  assert.equal(d.toISOString(), '2026-11-12T07:15:00.000Z');
});
