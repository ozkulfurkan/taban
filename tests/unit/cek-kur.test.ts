// Kur takipli çek yardımcıları. Çalıştırma: npm run test:unit
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { kurFarki, kurKarsiligi, parseKurTakip, todayRate } from '../../lib/cek-kur';

test('işaret yoksa alanlar temizlenir', () => {
  assert.deepEqual(parseKurTakip({ kurDoviz: 'USD', kurAlisKuru: 40 }, 'TRY'), { ok: true, value: { kurTakip: false, kurDoviz: null, kurAlisKuru: null } });
});

test('geçerli kur takibi', () => {
  const r = parseKurTakip({ kurTakip: true, kurDoviz: 'usd', kurAlisKuru: '40,12345' }, 'TRY');
  assert.deepEqual(r, { ok: true, value: { kurTakip: true, kurDoviz: 'USD', kurAlisKuru: 40.1235 } });
  // Kur boş: sunucu o günün kurunu doldurur
  assert.deepEqual(parseKurTakip({ kurTakip: true, kurDoviz: 'EUR' }, 'TRY'), { ok: true, value: { kurTakip: true, kurDoviz: 'EUR', kurAlisKuru: null } });
});

test('hatalı girişler', () => {
  assert.equal(parseKurTakip({ kurTakip: true, kurDoviz: 'GBP', kurAlisKuru: 40 }, 'TRY').ok, false);
  assert.equal(parseKurTakip({ kurTakip: true, kurDoviz: 'USD', kurAlisKuru: -1 }, 'TRY').ok, false);
  assert.equal(parseKurTakip({ kurTakip: true, kurDoviz: 'USD', kurAlisKuru: 'abc' }, 'TRY').ok, false);
  const fx = parseKurTakip({ kurTakip: true, kurDoviz: 'USD', kurAlisKuru: 40 }, 'USD');
  assert.equal(fx.ok, false);
  assert.match((fx as any).error, /TL/);
});

test('döviz karşılığı ve kur farkı', () => {
  assert.equal(kurKarsiligi(100000, 40), 2500);
  assert.equal(kurKarsiligi(100000, null), null);
  assert.deepEqual(kurFarki(100000, 40, 42), { dovizTutar: 2500, bugunTl: 105000, farkTl: 5000, farkYuzde: 5 });
  assert.deepEqual(kurFarki(100000, 40, 38), { dovizTutar: 2500, bugunTl: 95000, farkTl: -5000, farkYuzde: -5 });
  assert.deepEqual(kurFarki(100000, 40, 40), { dovizTutar: 2500, bugunTl: 100000, farkTl: 0, farkYuzde: 0 });
  assert.equal(kurFarki(100000, 40, null), null);
});

test('bugünkü kur seçimi', () => {
  assert.equal(todayRate({ usd: 42, eur: 45 }, 'USD'), 42);
  assert.equal(todayRate({ usd: 42, eur: 45 }, 'EUR'), 45);
  assert.equal(todayRate({ usd: 42 }, 'EUR'), null);
  assert.equal(todayRate(null, 'USD'), null);
});
