import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bankInfoLines, formatIban, parseBankInfo } from '../../lib/bank-info';

const one = JSON.stringify([{ bankName: 'KuveytTürk TL', iban: 'TR150020500009530059300001', accountName: 'ÖZKUL TERMOPLASTİK TABAN LTD. ŞTİ' }]);

test('banka bilgisi okunur satırlara çevrilir; ham JSON basılmaz', () => {
  assert.deepEqual(bankInfoLines(one), ['Banka: KuveytTürk TL · IBAN: TR15 0020 5000 0953 0059 3000 01 · Alıcı: ÖZKUL TERMOPLASTİK TABAN LTD. ŞTİ']);
  const two = JSON.stringify([{ bankName: 'Ziraat', iban: 'tr12 0001 0000 0000 0000 0000 01', accountName: '' }, { bankName: 'İş', iban: '', accountName: 'Firma' }, { bankName: '', iban: '', accountName: '' }]);
  assert.deepEqual(bankInfoLines(two), ['Banka: Ziraat · IBAN: TR12 0001 0000 0000 0000 0000 01', 'Banka: İş · Alıcı: Firma']);
  assert.deepEqual(bankInfoLines(JSON.stringify({ bankName: 'Tek', iban: 'TR1' })), ['Banka: Tek · IBAN: TR1']);
});

test('düz metin ve bozuk JSON aynen, boş değer hiç yazılmaz', () => {
  assert.deepEqual(bankInfoLines('Banka: Deneme'), ['Banka: Deneme']);
  assert.deepEqual(bankInfoLines('[bozuk'), ['[bozuk']);
  assert.deepEqual(bankInfoLines(''), []);
  assert.deepEqual(bankInfoLines(null), []);
  assert.deepEqual(bankInfoLines('[]'), []);
  assert.equal(formatIban(' tr15 00205 '), 'TR15 0020 5');
  assert.equal(parseBankInfo(one).length, 1);
  assert.deepEqual(parseBankInfo('x'), []);
});
