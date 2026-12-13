import { test } from 'node:test';
import assert from 'node:assert/strict';

import { edocTone, hasPdf, inTab, incomingBadges, isLocked, pendingCount } from '../src/core/einvoice';

test('kilit: gönderilmiş / kabul edilmiş belge satışı kilitler; hata, iptal, portalda silindi kilitlemez', () => {
  for (const s of ['QUEUED', 'DRAFT', 'SENT', 'ACCEPTED']) assert.equal(isLocked({ status: s }), true, s);
  for (const s of ['ERROR', 'REJECTED', 'CANCELLED', 'PORTAL_DELETED']) assert.equal(isLocked({ status: s }), false, s);
  assert.equal(isLocked(null), false);
  assert.equal(hasPdf({ status: 'SENT' }), true);
  assert.equal(hasPdf({ status: 'ERROR' }), false);
  assert.equal(edocTone('ACCEPTED'), 'success');
  assert.equal(edocTone('BILINMEYEN'), 'neutral');
});

test('gelen faturalar: sekmeler ve etiketler', () => {
  assert.equal(inTab({ status: 'NEW' }, 'pending'), true);
  assert.equal(inTab({ status: 'LINKED' }, 'pending'), false);
  assert.equal(inTab({ status: 'LINKED' }, 'history'), true);
  assert.equal(inTab({ status: 'IGNORED' }, 'history'), true);

  const label = (d: Parameters<typeof incomingBadges>[0]) => incomingBadges(d).map(b => b.label);
  assert.deepEqual(label({ status: 'NEW', profile: 'TICARIFATURA', response: null, typeCode: 'SATIS' }), ['Yanıt bekliyor']);
  assert.deepEqual(label({ status: 'NEW', profile: 'TEMELFATURA', response: null, typeCode: 'SATIS' }), []);
  assert.deepEqual(label({ status: 'LINKED', profile: 'TICARIFATURA', response: 'ACCEPTED', typeCode: 'IADE' }), ['Alışa kaydedildi', 'İade', 'Kabul edildi']);
  assert.deepEqual(label({ status: 'IGNORED', profile: 'TICARIFATURA', response: null, typeCode: null }), ['Yok sayıldı']);
  assert.equal(pendingCount({ counts: { NEW: 3, LINKED: 1 } }), 3);
  assert.equal(pendingCount(null), 0);
});
