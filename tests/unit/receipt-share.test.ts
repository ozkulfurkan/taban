import { test } from 'node:test';
import assert from 'node:assert/strict';

process.env.NEXTAUTH_SECRET = 'unit-test-secret';
process.env.NEXTAUTH_URL = 'https://ornek.test/';

test('makbuz linki: imzalı token doğrulanır; bozuk, taşınmış ya da biçimsiz token reddedilir', async () => {
  const { receiptShareToken, verifyReceiptShareToken, receiptShareUrl } = await import('../../lib/receipt-share');
  const t = receiptShareToken('ckabc123def456');
  assert.match(t, /^ckabc123def456\.[A-Za-z0-9_-]{32}$/);
  assert.equal(verifyReceiptShareToken(t), 'ckabc123def456');
  const sig = t.split('.')[1];
  assert.equal(verifyReceiptShareToken(`ckother000000.${sig}`), null);
  assert.equal(verifyReceiptShareToken(`ckabc123def456.${'A'.repeat(32)}`), null);
  for (const bad of [undefined, 42, '', 'ckabc123def456', '.x', `../x.${sig}`, 'a'.repeat(200)]) assert.equal(verifyReceiptShareToken(bad), null);
  assert.equal(receiptShareUrl('ckabc123def456'), `https://ornek.test/makbuz/${t}`);
  // Anahtar değişirse eski linkler geçersiz
  process.env.NEXTAUTH_SECRET = 'baska';
  assert.equal(verifyReceiptShareToken(t), null);
});
