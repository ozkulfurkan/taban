import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FULL, SHOE, SHORT, coverScale, footPose, landings, type Foot } from '../src/components/intro/gait';
import { dayKey, introMode } from '../src/core/intro';

test('günün ilk açılışı tam, sonrakiler kısa; hareketi azalt her zaman sade', () => {
  assert.equal(introMode(null, '2026-12-23', false), 'full');
  assert.equal(introMode('2026-12-22', '2026-12-23', false), 'full');
  assert.equal(introMode('2026-12-23', '2026-12-23', false), 'short');
  assert.equal(introMode(null, '2026-12-23', true), 'still');
  assert.equal(introMode('2026-12-23', '2026-12-23', true), 'still');
});

test('gün cihazın yerel gününe göre değişir', () => {
  assert.equal(dayKey(new Date(2026, 0, 5, 23, 59)), '2026-01-05');
  assert.equal(dayKey(new Date(2026, 0, 6, 0, 0)), '2026-01-06');
});

for (const [name, tl] of [['tam', FULL], ['kısa', SHORT]] as const) {
  test(`${name}: adımlar sol-sağ sırayla atılır, iki ayak birden havada en yüksekte olmaz`, () => {
    tl.steps.forEach((s, i) => assert.equal(s.foot, i % 2 ? 'R' : 'L'));
    if (tl === SHORT) return;
    for (let t = 0; t < tl.openAt; t += 5) assert.ok(footPose(tl.steps, 'L', t).lift + footPose(tl.steps, 'R', t).lift < 1.4, `t=${t}`);
  });

  test(`${name}: yerdeki ayak kaymaz, hareket sıçramasızdır`, () => {
    for (const foot of ['L', 'R'] as Foot[]) {
      const mine = tl.steps.filter(s => s.foot === foot);
      mine.forEach((s, i) => {
        const until = mine[i + 1]?.at ?? tl.end;
        for (let t = s.at + s.dur; t < until; t += 10) {
          const p = footPose(tl.steps, foot, t);
          assert.equal(Math.round(p.y * 10), s.to * 10);
          assert.ok(p.lift < 0.01 && Math.abs(p.pitch) < 0.01);
        }
      });
      // 16 ms'lik karede en çok yarım ayakkabı boyu
      for (let t = 0; t < tl.end; t += 16) {
        const d = Math.abs(footPose(tl.steps, foot, t + 16).y - footPose(tl.steps, foot, t).y);
        assert.ok(d < SHOE.h / 2, `${foot} t=${t} d=${d}`);
      }
    }
  });

  test(`${name}: pencere açılmadan önce çift yan yana durur`, () => {
    const l = footPose(tl.steps, 'L', tl.openAt); const r = footPose(tl.steps, 'R', tl.openAt);
    assert.ok(Math.abs(l.y - r.y) < 0.5);
    assert.equal(l.y, tl.restY);
    assert.equal(l.x, -r.x);
    assert.ok(landings(tl).every(s => s.at < tl.openAt));
    assert.ok(tl.end <= 3000);
  });
}

test('izler, üstüne basan ayak yerdeyken belirir ve sonunda örtülmez', () => {
  for (const p of FULL.prints) {
    assert.ok(footPose(FULL.steps, p.foot, p.at).lift < 0.05, p.letter);
    assert.ok(p.y - SHOE.h / 2 > FULL.restY + SHOE.h / 2);
  }
});

test('pencere her ekran boyutunu tamamen açar', () => {
  // Taban çizgisinin merkeze en yakın noktası 34 birimden uzak: bkz. OUTLINE bel bölümü
  for (const [w, h] of [[320, 568], [390, 844], [430, 932], [800, 1280]]) assert.ok(coverScale(w, h) * 34 >= Math.hypot(w, h) / 2);
});
