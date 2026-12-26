import { test } from 'node:test';
import assert from 'node:assert/strict';
import { strFromU8, unzipSync } from 'fflate';
import * as XLSX from 'xlsx';
import { buildSheets, buildWorkbook, buildZip, docPath, excelDay, moneyIn, moneyOut, purchaseVat, runLimited, sumDocs, zipName, type AccountantData, type DocRow, type EDoc } from '@/lib/accountant-file';

const row = (o: Partial<DocRow>): DocRow => ({ date: '2026-05-31', no: 'S-1', eNo: null, eStatus: null, party: 'Örnek', taxId: '1234567890', taxOffice: null, currency: 'TRY', base: 100, vatRate: 20, vat: 20, withheld: 0, total: 120, note: null, ...o });
const doc = (o: Partial<EDoc>): EDoc => ({ id: 'a', dir: 'out', kind: 'EFATURA', no: 'FTR1', date: '2026-05-31', party: 'Örnek', taxId: '1234567890', status: 'Gönderildi', amount: 120, currency: 'TRY', void: false, ...o });
const data: AccountantData = {
  company: { name: 'Ağaç & Şimşek / Ltd.', taxId: '1', taxOffice: null }, month: '2026-05', hiddenPersonnel: 2,
  sales: [row({}), row({ no: 'S-2', base: 0.1, vat: 0.2, total: 0.3 }), row({ no: 'S-3', currency: 'USD', base: 50, vat: 0, total: 50 })],
  purchases: [], returns: [{ ...row({ no: 'I-1' }), side: 'sale' }],
  money: [
    { date: '2026-05-01', direction: 'in', kind: 'Tahsilat', party: 'Örnek', account: 'Kasa', method: 'Nakit', amount: 10, currency: 'TRY', notes: '=1+1' },
    { date: '2026-05-01', direction: 'out', kind: 'Hesaplar arası', party: null, account: 'Kasa', method: 'Transfer', amount: 99, currency: 'TRY', notes: null },
  ],
  cheques: [], expenses: [],
};

test('toplamlar para birimine göre ayrı, TRY önce, kuruş hatasız; aktarım toplama girmez', () => {
  assert.deepEqual(sumDocs(data.sales), [
    { currency: 'TRY', count: 2, base: 100.1, vat: 20.2, withheld: 0, total: 120.3 },
    { currency: 'USD', count: 1, base: 50, vat: 0, withheld: 0, total: 50 },
  ]);
  assert.equal(moneyIn(data).length, 1);
  assert.equal(moneyOut(data).length, 0);
});

test('alış KDV: bağlı faturadan; tutar ya da döviz tutmuyorsa kayıttaki orandan', () => {
  assert.deepEqual(purchaseVat(120, 20), { base: 100, vat: 20, vatRate: 20 });
  assert.deepEqual(purchaseVat(-120, 0), { base: 120, vat: 0, vatRate: 0 });
  assert.deepEqual(purchaseVat(215, 0, { payable: 215, taxTotal: 15, currency: 'TRY' }, 'TRY'), { base: 200, vat: 15, vatRate: null });
  assert.deepEqual(purchaseVat(120, 20, { payable: 120, taxTotal: 20, currency: 'TRY' }, 'TRY'), { base: 100, vat: 20, vatRate: 20 });
  assert.deepEqual(purchaseVat(120, 20, { payable: 120, taxTotal: 5, currency: 'USD' }, 'TRY'), { base: 100, vat: 20, vatRate: 20 });
});

test('dosya yolları: iptal ayrı klasörde, gelen belgede VKN, sakıncalı karakter yok', () => {
  assert.equal(docPath(doc({}), 'xml'), 'Giden belgeler/FTR1.xml');
  assert.equal(docPath(doc({ void: true }), 'pdf'), 'Giden belgeler/İptal ve red/FTR1.pdf');
  assert.equal(docPath(doc({ dir: 'in', no: '../a/b' }), 'xml'), 'Gelen belgeler/..-a-b-1234567890.xml');
  assert.equal(zipName(data), 'muhasebe-2026-05-agac-simsek-ltd.zip');
  assert.equal(zipName({ ...data, company: { name: 'IŞIK İĞNE ÖÇÜ' } }), 'muhasebe-2026-05-isik-igne-ocu.zip');
  assert.equal(excelDay('2026-01-01'), 46023);
});

test('ZIP: Excel okunur, sayılar sayı, formül çalışmaz, aynı ad ezilmez, inmeyen belge listelenir', async () => {
  const docs = [doc({}), doc({ id: 'b' }), doc({ id: 'c', dir: 'in', no: 'GLN9' })];
  const files = [
    { doc: docs[0], type: 'xml' as const, data: new Uint8Array([60, 97]) }, { doc: docs[1], type: 'xml' as const, data: new Uint8Array([60, 98]) },
    { doc: docs[2], type: 'xml' as const, error: 'Zaman aşımı' },
  ];
  const zip = unzipSync(buildZip(data, await buildWorkbook(buildSheets(data, files, 'Entegratör kapalı', docs)), files));
  assert.deepEqual(Object.keys(zip).sort(), ['Giden belgeler/FTR1 (2).xml', 'Giden belgeler/FTR1.xml', 'muhasebe-2026-05.xlsx', 'İNDİRİLEMEYEN BELGELER.txt'].sort());
  assert.match(strFromU8(zip['İNDİRİLEMEYEN BELGELER.txt']), /GLN9 \(XML\) - Örnek: Zaman aşımı/);
  const wb = XLSX.read(zip['muhasebe-2026-05.xlsx'], { cellNF: true });
  assert.deepEqual(wb.SheetNames, ['Özet', 'Satışlar', 'Alışlar', 'İadeler', 'Tahsilat ve ödemeler', 'Çekler', 'Giderler', 'e-Belgeler']);
  const s = wb.Sheets['Satışlar'];
  assert.deepEqual([s.A2.v, s.A2.z, s.I2.v, s.I2.t], [excelDay('2026-05-31'), 'dd.mm.yyyy', 100, 'n']);
  const cells = XLSX.utils.sheet_to_json<any[]>(s, { header: 1 });
  assert.deepEqual(cells.filter(r => String(r[0]).startsWith('Toplam')).map(r => [r[7], r[8], r[10], r[12]]), [['TRY', 100.1, 20.2, 120.3], ['USD', 50, 0, 50]]);
  const pay = wb.Sheets['Tahsilat ve ödemeler'];
  assert.equal(pay.I2.v, '=1+1');
  assert.equal(pay.I2.f, undefined);
  const text = XLSX.utils.sheet_to_csv(wb.Sheets['Özet']);
  assert.match(text, /2 personel ödemesi/);
  assert.match(text, /Entegratör kapalı/);
  assert.match(XLSX.utils.sheet_to_csv(wb.Sheets['e-Belgeler']), /İNDİRİLEMEDİ: Zaman aşımı/);
});

test('runLimited: her iş bir kez, en çok sınır kadarı aynı anda', async () => {
  let now = 0, max = 0;
  const seen: number[] = [];
  await runLimited(Array.from({ length: 11 }, (_, i) => i), 4, async i => { max = Math.max(max, ++now); await new Promise(r => setTimeout(r, 2)); seen.push(i); now--; });
  assert.equal(max, 4);
  assert.deepEqual(seen.sort((a, b) => a - b), Array.from({ length: 11 }, (_, i) => i));
  await runLimited([], 4, async () => assert.fail());
});
