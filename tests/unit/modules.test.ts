// B-4: menüde gizlenen modüller. Çalıştırma: npm run test:unit
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanModules, hiddenByModule } from '../../lib/modules';

test('geçersiz ve tekrarlı anahtarlar atılır', () => {
  assert.deepEqual(cleanModules(['fason', 'x', 'fason', 3, 'cek']), ['fason', 'cek']);
  assert.deepEqual(cleanModules('fason'), []);
});
test('kapalı modülün bağlantıları ve alt sayfaları gizlenir', () => {
  assert.equal(hiddenByModule(['fason'], '/subcontractors'), true);
  assert.equal(hiddenByModule(['fason'], '/subcontractor-orders/new'), true);
  assert.equal(hiddenByModule(['fason'], '/customers'), false);
  assert.equal(hiddenByModule(['raporlar'], '/raporlar?x=1'), true);
  assert.equal(hiddenByModule([], '/personnel'), false);
  assert.equal(hiddenByModule(undefined, '/personnel'), false);
});
