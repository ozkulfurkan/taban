import test from 'node:test';
import assert from 'node:assert/strict';
import { quickNewItems } from '../../lib/quick-new';
import { waPhone, waUrl } from '../../lib/wa';
import { docText, pdfName } from '../../lib/doc-share-text';

const keys = (u: any) => quickNewItems(u).map(i => i.key);

test('G-84: "+ Yeni" yetkiye göre süzülür', () => {
  assert.deepEqual(keys({ role: 'COMPANY_OWNER' }), ['sale', 'collection', 'expense', 'customer', 'product']);
  assert.deepEqual(keys({ role: 'EDITOR', allowedPages: ['accounts'] }), ['expense']);
  assert.deepEqual(keys({ role: 'EDITOR', allowedPages: ['invoices', 'dashboard'] }), ['sale']);
  assert.deepEqual(keys({ role: 'EDITOR', allowedPages: ['customers'] }), ['collection', 'customer']);
  // Salt okunur, usta, nakliyeci ve portal: düğme yok
  assert.deepEqual(keys({ role: 'VIEWER', allowedPages: ['invoices', 'customers', 'products'] }), []);
  assert.deepEqual(keys({ role: 'EDITOR', allowedPages: ['orders-view', 'material-orders'] }), []);
  assert.deepEqual(keys({ role: 'EDITOR', allowedPages: ['sevkiyat'] }), []);
  assert.deepEqual(keys({ type: 'portal', role: 'COMPANY_OWNER' }), []);
  assert.deepEqual(keys(null), []);
});

test('G-84: WhatsApp numarası ve metni', () => {
  assert.equal(waPhone('0532 111 22 33'), '905321112233');
  assert.equal(waPhone('532 111 22 33'), '905321112233');
  assert.equal(waPhone('+90 532 111 22 33'), '905321112233');
  assert.equal(waPhone('0049 170 1234567'), '491701234567');
  assert.equal(waPhone(null), '');
  assert.equal(waUrl('05321112233', 'a & b'), 'https://wa.me/905321112233?text=a%20%26%20b');
  assert.equal(docText({ name: 'Yıldız Ayakkabı', what: 'satış belgeniz', no: 'INV-1', total: -1234.5, currency: 'TRY' }), 'Sayın Yıldız Ayakkabı, INV-1 numaralı satış belgeniz: 1.234,50 TRY');
  assert.equal(docText({ name: 'A', what: 'x', no: 'PF-1', total: 10, currency: 'USD', lang: 'en' }), 'Dear A, please find our proforma invoice PF-1 (10.00 USD).');
  assert.equal(pdfName('SAT/2026 Ş1'), 'SAT_2026_S1.pdf');
  assert.equal(pdfName(null, 'alis'), 'alis.pdf');
});
