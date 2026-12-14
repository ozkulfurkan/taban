// Belge numarası (G-36): entegratördeki son numaradan devam. Çalıştırma: npm run test:unit
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { docPrefix, formatDocNo, manualSeq, remoteSeq, seqOf, sequenceFloor, seriesFor, trYear } from '../../lib/einvoice/numbering';
import { maxDocNo, parseDocNumbers } from '../../lib/einvoice/digitalplanet';
import { MockProvider } from '../../lib/einvoice/mock';
import type { EInvoiceProvider } from '../../lib/einvoice/provider';

const despatchList = `<soap:Envelope><soap:Body><GetAvailableSentDespatchesByIssueDateResponse>
<GetAvailableSentDespatchesByIssueDateResult><ServiceResult>Successful</ServiceResult><Despatches>
<DespatchInfoResult><UUID>a</UUID><DespatchId>D012026000000139</DespatchId><Direction>Outgoing</Direction></DespatchInfoResult>
<DespatchInfoResult><UUID>b</UUID><DespatchId>D012026000000098</DespatchId></DespatchInfoResult>
<DespatchInfoResult><UUID>c</UUID><DespatchId>D012025000000900</DespatchId></DespatchInfoResult>
<DespatchInfoResult><UUID>d</UUID><DespatchId>X012026000000500</DespatchId></DespatchInfoResult>
</Despatches></GetAvailableSentDespatchesByIssueDateResult></GetAvailableSentDespatchesByIssueDateResponse></soap:Body></soap:Envelope>`;

test('liste yanıtından numaralar: base64 içerik atlanır, ön ek ve yıl süzülür, en büyüğü seçilir', () => {
  const nums = parseDocNumbers(despatchList, 'DespatchId');
  assert.deepEqual(nums, ['D012026000000139', 'D012026000000098', 'D012025000000900', 'X012026000000500']);
  assert.equal(maxDocNo(nums, 'D012026'), 'D012026000000139');
  assert.equal(maxDocNo(nums, 'd012025'), 'D012025000000900');
  assert.equal(maxDocNo(nums, 'FTR2026'), null);
  const inv = '<a:InvoiceInfoResult><a:InvoiceId>FTR2026000000052</a:InvoiceId><a:ReturnValue><InvoiceId>FTR2026000000999</InvoiceId></a:ReturnValue></a:InvoiceInfoResult>';
  assert.deepEqual(parseDocNumbers(inv, 'InvoiceId'), ['FTR2026000000052']);
  assert.deepEqual(parseDocNumbers('<Invoices/>', 'InvoiceId'), []);
  assert.equal(maxDocNo(['D01202600000013', 'D012026ABC000139'], 'D012026'), null); // 16 hane ve rakam şartı
});

test('sıra: seqOf, elle girilen, seri ve yıl', () => {
  assert.equal(seqOf('D012026000000139', 'D012026'), 139);
  assert.equal(seqOf('d012026000000139', 'D012026'), 139);
  assert.equal(seqOf('D012025000000139', 'D012026'), 0);
  assert.equal(seqOf(null, 'D012026'), 0);
  assert.equal(formatDocNo('d01', 2026, 140), 'D012026000000140');
  assert.equal(docPrefix('d01', 2026), 'D012026');
  assert.equal(manualSeq({ lastDocNos: { D012026: 200 } }, 'd012026'), 200);
  assert.equal(manualSeq({ lastDocNos: { D012026: 'x' } }, 'D012026'), 0);
  assert.equal(manualSeq(null, 'D012026'), 0);
  assert.equal(seriesFor('EIRSALIYE', { seriesIrsaliye: 'D01' }), 'D01');
  assert.equal(seriesFor('EARSIV', {}), 'ARS');
  assert.equal(trYear(new Date('2026-12-31T21:30:00Z')), 2027); // Türkiye saatiyle yılbaşı
});

test('alt sınır: entegratördeki ve elle girilen sıranın büyüğü; entegratör hatası gönderimi engellemez', async () => {
  const mock = new MockProvider();
  assert.equal(await sequenceFloor(mock, null, 'EIRSALIYE', 'D012026'), 139);
  assert.equal(await sequenceFloor(mock, { lastDocNos: { D012026: 200 } }, 'EIRSALIYE', 'D012026'), 200);
  assert.equal(await sequenceFloor(mock, null, 'EFATURA', 'FTR2026'), 0);
  const prevError = console.error; console.error = () => {};
  try {
    assert.equal(await remoteSeq(mock, 'EFATURA', 'ERR2026'), null);
    assert.equal(await sequenceFloor(mock, { lastDocNos: { ERR2026: 12 } }, 'EFATURA', 'ERR2026'), 12);
  } finally { console.error = prevError; }
  const slow = { lastDocNo: () => new Promise<string>(r => setTimeout(() => r('D012026000000500'), 200)) } as unknown as EInvoiceProvider;
  assert.equal(await remoteSeq(slow, 'EIRSALIYE', 'D012026', 20), null); // süre aşımı
});
