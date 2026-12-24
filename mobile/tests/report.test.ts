import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bucketText, changeText, periodText, qtyText, reportHtml, type ReportRows, type ReportSummary } from '../src/core/report';

const report: ReportSummary = {
  period: { from: '2026-12-01', to: '2026-12-24' }, previous: { from: '2026-11-07', to: '2026-11-30' }, bucket: 'day',
  rates: { target: 'TRY', note: 'Belge tarihindeki TCMB döviz satış kuru', missingDays: [] },
  summary: { total: { net: 1500 }, docCount: 3, qtyByUnit: [{ unit: 'çift', qty: 240 }, { unit: 'kg', qty: 12.5 }], byCurrency: [{ currency: 'TRY', net: 1500 }], change: { totalNet: null, docCount: null } },
  trend: [],
};
const rows: ReportRows = {
  rows: [{ key: 'a', code: 'T1', name: 'Taban <b>&', category: null, qtyByUnit: [{ unit: 'çift', qty: 240 }], byCurrency: [{ currency: 'USD', net: 40 }], revenueTarget: 1500, share: 100, docCount: 3 }],
  total: 1, subtotals: { byUnit: [{ unit: 'çift', qty: 240 }], revenueTarget: 1500 }, target: 'TRY',
};

test('rapor metinleri: birimler toplanmaz, önceki dönem yoksa oran yazılmaz', () => {
  assert.equal(qtyText(report.summary.qtyByUnit), '240 çift + 12,5 kg');
  assert.equal(qtyText([]), '—');
  assert.equal(changeText(null), 'Önceki dönemde kayıt yok');
  assert.equal(changeText(12.5), 'Önceki döneme göre +12,5%');
  assert.equal(periodText(report.period), '01.12.2026 – 24.12.2026');
  assert.equal(periodText({ from: '2026-12-24', to: '2026-12-24' }), '24.12.2026');
  assert.equal(bucketText('2026-12-05', 'week'), '05.12');
  assert.equal(bucketText('2026-12-01', 'month'), '12.2026');
});

test('rapor PDF HTML: ürün adı kaçışlı, iki döviz ve toplam yazılı', () => {
  const html = reportHtml({ side: 'sales', groupLabel: 'Ürüne göre', companyName: 'Örnek & Ortakları', report, rows });
  assert.ok(html.includes('Taban &lt;b&gt;&amp;') && !html.includes('Taban <b>'));
  assert.ok(html.includes('Örnek &amp; Ortakları') && html.includes('40,00 USD') && html.includes('1.500,00 TRY') && html.includes('Satış raporu'));
});
