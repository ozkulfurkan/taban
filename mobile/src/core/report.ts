// "Satış ve Alış" raporu (web /raporlar/satis-alis ile aynı uçlar). Saf modül (testli): tipler, metinler ve PDF HTML'i.
import { fmtMoney, fmtPct, fmtQty } from '@shared/reports/registry';

export type Side = 'sales' | 'purchases';
type Qty = { unit: string; qty: number };
export type ReportSummary = {
  period: { from: string; to: string }; previous: { from: string; to: string }; bucket: 'day' | 'week' | 'month';
  rates: { target: string; note: string; missingDays: string[] };
  summary: {
    total: { net: number }; docCount: number; qtyByUnit: Qty[];
    byCurrency: { currency: string; net: number }[];
    change: { totalNet: number | null; docCount: number | null };
  };
  trend: { bucket: string; net: number }[];
};
export type ReportLine = {
  key: string; code: string | null; name: string; category: string | null; qtyByUnit: Qty[];
  byCurrency: { currency: string; net: number }[]; revenueTarget: number; share: number; docCount: number;
};
export type ReportRows = { rows: ReportLine[]; total: number; subtotals: { byUnit: Qty[]; revenueTarget: number }; target: string };
export type ReportDoc = { docId: string; docNo: string; date: string; isReturn: boolean; party: string; item: string; unit: string | null; qty: number; currency: string; net: number };

/** Birimler toplanmaz: "240 çift + 12 kg" */
export const qtyText = (list: Qty[]) => list.map(q => fmtQty(q.qty, q.unit)).join(' + ') || '—';

/** Önceki dönemle karşılaştırma; önceki dönemde kayıt yoksa oran uydurulmaz */
export const changeText = (pct: number | null) => (pct == null ? 'Önceki dönemde kayıt yok' : `Önceki döneme göre ${fmtPct(pct)}`);

const dayText = (iso: string) => iso.split('-').reverse().join('.');
export const periodText = (p: { from: string; to: string }) => (p.from === p.to ? dayText(p.from) : `${dayText(p.from)} – ${dayText(p.to)}`);
/** Trend çubuğunun adı: gün ve hafta "05.12", ay "12.2026" */
export const bucketText = (iso: string, bucket: ReportSummary['bucket']) => {
  const [y, m, d] = iso.split('-');
  return bucket === 'month' ? `${m}.${y}` : `${d}.${m}`;
};

const esc = (v: unknown) => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));

export function reportHtml(o: { side: Side; groupLabel: string; companyName?: string | null; report: ReportSummary; rows: ReportRows }) {
  const { report: r, rows } = o;
  const s = r.summary, target = r.rates.target;
  const title = o.side === 'sales' ? 'Satış raporu' : 'Alış raporu';
  const card = (k: string, v: string, sub = '') => `<div class="c"><span>${esc(k)}</span><b>${esc(v)}</b>${sub ? `<i>${esc(sub)}</i>` : ''}</div>`;
  return `<!doctype html><html lang="tr"><head><meta charset="utf-8"><title>${title}</title><style>
@page { size: A4; margin: 14mm; }
* { box-sizing: border-box; margin: 0; padding: 0; }
body { font-family: Arial, Helvetica, sans-serif; font-size: 10pt; color: #231E19; }
header { border-bottom: 2px solid #6B1A2C; padding-bottom: 8px; margin-bottom: 12px; }
h1 { font-size: 16pt; } header div { color: #5E554C; margin-top: 3px; }
.cs { display: flex; gap: 8px; margin-bottom: 12px; }
.c { flex: 1; border: 1px solid #DDD3CC; border-radius: 6px; padding: 8px; } .c span, .c i { display: block; font-size: 8pt; color: #5E554C; font-style: normal; } .c b { display: block; font-size: 12pt; margin: 2px 0; }
table { width: 100%; border-collapse: collapse; } thead { display: table-header-group; } tr { page-break-inside: avoid; }
th, td { padding: 5px 6px; border-bottom: 1px solid #E8E0DA; text-align: left; vertical-align: top; } th { font-size: 8pt; background: #F6F1ED; }
.r { text-align: right; white-space: nowrap; } tfoot td { font-weight: bold; border-top: 2px solid #6B1A2C; }
p { font-size: 8pt; color: #5E554C; margin-top: 10px; }
</style></head><body>
<header><h1>${title}</h1><div>${o.companyName ? `${esc(o.companyName)} · ` : ''}${esc(periodText(r.period))} · ${esc(o.groupLabel)}</div></header>
<div class="cs">${card('Toplam (KDV hariç)', fmtMoney(s.total.net, target), changeText(s.change.totalNet))}${card('Miktar', qtyText(s.qtyByUnit))}${card('Belge', String(s.docCount))}</div>
<table><thead><tr><th>Ad</th><th class="r">Miktar</th><th class="r">Belge dövizi</th><th class="r">Tutar (${esc(target)})</th><th class="r">Pay</th></tr></thead><tbody>
${rows.rows.map(l => `<tr><td>${l.code ? `<b>${esc(l.code)}</b> · ` : ''}${esc(l.name)}</td><td class="r">${esc(qtyText(l.qtyByUnit))}</td><td class="r">${l.byCurrency.map(c => esc(fmtMoney(c.net, c.currency))).join('<br>')}</td><td class="r">${esc(fmtMoney(l.revenueTarget, target))}</td><td class="r">%${esc(l.share.toLocaleString('tr-TR', { maximumFractionDigits: 1 }))}</td></tr>`).join('\n')}
</tbody><tfoot><tr><td>Toplam</td><td class="r">${esc(qtyText(rows.subtotals.byUnit))}</td><td></td><td class="r">${esc(fmtMoney(rows.subtotals.revenueTarget, target))}</td><td></td></tr></tfoot></table>
<p>Tutarlar KDV hariçtir; iadeler düşülmüştür, iptal ve taslak belgeler dahil değildir. ${esc(r.rates.note)}.</p>
</body></html>`;
}
