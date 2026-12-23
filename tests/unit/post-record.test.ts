import { test } from 'node:test';
import assert from 'node:assert/strict';
import { recordError, SAVE_FAILED } from '../../lib/post-record';

test('kayıt hatası: sunucunun mesajı, teknik mesajın Türkçesi, mesaj yoksa genel açıklama', () => {
  assert.equal(recordError(400, 'Geçersiz birim'), 'Geçersiz birim');
  assert.match(recordError(401, 'Unauthorized'), /Oturumunuz sona ermiş/);
  assert.match(recordError(403, undefined), /yetkiniz yok/);
  assert.equal(recordError(500, undefined), SAVE_FAILED);
  assert.equal(recordError(500, { kod: 1 }), SAVE_FAILED);
});
