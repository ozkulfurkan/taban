'use client';

// Numune raporu: müşteri, ürün ya da ay bazında gönderilen numune, miktar, maliyet ve siparişe dönüş oranı.
import { useEffect, useState } from 'react';
import Link from 'next/link';
import AppShell from '@/app/components/app-shell';
import BackLink from '@/app/components/back-link';
import { Download, Loader2 } from '@/app/components/icons';
import { fmtQty } from '@/lib/reports/registry';
import { toDateInputValue } from '@/lib/time';
import type { ReportRow } from '@/lib/sample-rules';

const GROUPS = [
  { value: 'customer', label: 'Müşteriye göre' },
  { value: 'product', label: 'Ürüne göre' },
  { value: 'month', label: 'Aya göre' },
] as const;
type Group = (typeof GROUPS)[number]['value'];

type Totals = { sent: number; converted: number; rate: number; waiting: number; oldestWaitingDays: number; overdue: number; cost: number };

const yearStart = () => `${new Date().getFullYear()}-01-01`;
const pct = (n: number) => `%${n.toLocaleString('tr-TR', { maximumFractionDigits: 1 })}`;
const money = (n: number) => n.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export default function SampleReportPage() {
  const [from, setFrom] = useState(yearStart());
  const [to, setTo] = useState(toDateInputValue(new Date()));
  const [groupBy, setGroupBy] = useState<Group>('customer');
  const [data, setData] = useState<{ rows: ReportRow[]; totals: Totals } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    setLoading(true); setError('');
    const qs = new URLSearchParams({ groupBy, ...(from ? { from } : {}), ...(to ? { to } : {}) });
    fetch(`/api/samples/report?${qs}`)
      .then(async r => { if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || 'Rapor alınamadı'); return r.json(); })
      .then(setData).catch(e => setError(e.message)).finally(() => setLoading(false));
  }, [from, to, groupBy]);

  const groupLabel = GROUPS.find(g => g.value === groupBy)!.label;
  const exportExcel = async () => {
    if (!data) return;
    const XLSX = await import('xlsx');
    const wb = XLSX.utils.book_new();
    const t = data.totals;
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([
      ['Numune raporu'], [`Dönem: ${from || '—'} – ${to || '—'}`], [`Gruplama: ${groupLabel}`], [],
      ['Gönderilen numune', t.sent], ['Siparişe dönen', t.converted], ['Dönüş oranı %', t.rate],
      ['Bekleyen', t.waiting], ['En eski bekleyen (gün)', t.oldestWaitingDays], ['İadesi geciken', t.overdue], ['Numune maliyeti', t.cost],
    ]), 'Özet');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([
      [groupLabel.replace(' göre', ''), 'Gönderilen', 'Miktar', 'Birim', 'Maliyet', 'Siparişe dönen', 'Dönüş %', 'Ort. gün (siparişe)', 'Bekleyen'],
      ...data.rows.map(r => [r.label, r.sent, r.quantity, r.unit, r.cost, r.converted, r.rate, r.avgDaysToOrder ?? '', r.waiting]),
    ]), 'Satırlar');
    XLSX.writeFile(wb, `numune-raporu-${groupBy}-${from}-${to}.xlsx`);
  };

  const t = data?.totals;
  const cards = t ? [
    { k: 'sent', label: 'Gönderilen numune', value: String(t.sent) },
    { k: 'rate', label: 'Siparişe dönüş', value: `${pct(t.rate)} (${t.converted})` },
    { k: 'waiting', label: 'Bekleyen', value: t.waiting ? `${t.waiting} · en eski ${t.oldestWaitingDays} gün` : '0' },
    { k: 'overdue', label: 'İadesi geciken', value: String(t.overdue) },
    { k: 'cost', label: 'Numune maliyeti', value: money(t.cost) },
  ] : [];

  return (
    <AppShell>
      <div className="space-y-4">
        <BackLink href="/raporlar" label="Raporlar" />
        <div className="flex items-center gap-3 flex-wrap justify-between">
          <h1 className="page-title">Numune raporu</h1>
          <div className="flex gap-2">
            <Link href="/samples" className="btn-secondary">Numuneler</Link>
            <button type="button" className="btn-secondary" onClick={exportExcel} disabled={!data?.rows.length} data-testid="sample-report-excel"><Download className="w-4 h-4" /> Excel</button>
          </div>
        </div>

        <div className="card p-3 flex gap-3 flex-wrap items-end">
          <label className="text-xs text-ink-500">Talep tarihi başlangıç
            <input type="date" className="input mt-1" value={from} onChange={e => setFrom(e.target.value)} data-testid="sample-report-from" />
          </label>
          <label className="text-xs text-ink-500">Bitiş
            <input type="date" className="input mt-1" value={to} onChange={e => setTo(e.target.value)} data-testid="sample-report-to" />
          </label>
          <div className="flex gap-1" role="tablist">
            {GROUPS.map(g => (
              <button key={g.value} type="button" role="tab" aria-selected={groupBy === g.value} onClick={() => setGroupBy(g.value)} data-testid={`sample-report-group-${g.value}`}
                className={`px-3 py-2 rounded-lg text-sm font-medium border ${groupBy === g.value ? 'border-brand-600 bg-brand-50 text-brand-800' : 'border-ink-200 text-ink-600 hover:bg-ink-50'}`}>
                {g.label}
              </button>
            ))}
          </div>
        </div>

        {error && <p className="rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-sm text-red-700" role="alert">{error}</p>}

        <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
          {cards.map(c => (
            <div key={c.k} className="card px-4 py-3" data-testid={`sample-report-${c.k}`}>
              <p className="text-xs text-ink-500">{c.label}</p>
              <p className="text-xl font-semibold text-ink-900">{c.value}</p>
            </div>
          ))}
        </div>

        <div className="card overflow-x-auto">
          {loading && !data ? (
            <div className="p-10 flex justify-center"><Loader2 className="w-6 h-6 animate-spin text-ink-400" /></div>
          ) : !data?.rows.length ? (
            <p className="p-10 text-center text-ink-500">Bu dönemde numune yok.</p>
          ) : (
            <table className="table-base" data-testid="sample-report-table">
              <thead>
                <tr>
                  <th>{groupBy === 'customer' ? 'Müşteri' : groupBy === 'product' ? 'Ürün' : 'Ay'}</th>
                  <th className="text-right">Gönderilen</th><th className="text-right">Miktar</th><th className="text-right">Maliyet</th>
                  <th className="text-right">Siparişe dönen</th><th className="text-right">Dönüş</th><th className="text-right">Ort. gün</th><th className="text-right">Bekleyen</th>
                </tr>
              </thead>
              <tbody>
                {data.rows.map(r => (
                  <tr key={r.key} data-testid="sample-report-row">
                    <td className="font-medium">
                      {groupBy === 'customer' && r.key && !r.key.startsWith('p:') ? <Link href={`/samples?customerId=${r.key}`} className="text-brand-700 hover:underline">{r.label}</Link>
                        : groupBy === 'product' && r.key && !r.key.startsWith('d:') ? <Link href={`/samples?productId=${r.key}`} className="text-brand-700 hover:underline">{r.label}</Link>
                        : r.label}
                    </td>
                    <td className="text-right">{r.sent}</td>
                    <td className="text-right whitespace-nowrap">{r.sent ? fmtQty(r.quantity, r.unit) : '—'}</td>
                    <td className="text-right">{r.cost ? money(r.cost) : '—'}</td>
                    <td className="text-right">{r.converted}</td>
                    <td className="text-right font-semibold" data-testid="sample-report-rate">{r.sent ? pct(r.rate) : '—'}</td>
                    <td className="text-right">{r.avgDaysToOrder ?? '—'}</td>
                    <td className="text-right">{r.waiting || ''}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
        <p className="text-xs text-ink-500">Siparişe dönüş: numune bir siparişe bağlandıysa ya da müşteri gönderimden sonra numunedeki ürünlerden birini sipariş ettiyse dönmüş sayılır. Oran gönderilen numuneler üzerinden hesaplanır.</p>
      </div>
    </AppShell>
  );
}
