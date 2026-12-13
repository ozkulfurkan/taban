'use client';

import { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import AppShell from '@/app/components/app-shell';
import BackLink from '@/app/components/back-link';
import { Pager } from '@/app/components/pager';
import { Download, FileText, Loader2, Star, Trash2, X } from '@/app/components/icons';
import { FilterChips, MultiSelect, PeriodPicker, type Option } from '../components/filters';
import { CurrencyMix, TopList, TrendChart } from '../components/charts';
import { GROUP_LABELS, PAYMENT_LABELS, fmtMoney, fmtPct, fmtQty } from '@/lib/reports/registry';
import { presetRange, type PeriodPreset } from '@/lib/reports/period';
import { formatDate } from '@/lib/time';

type Side = 'sales' | 'purchases';
type Options = {
  customers: Array<{ id: string; name: string }>; customerCategories: Array<{ id: string; name: string }>;
  suppliers: Array<{ id: string; name: string }>; supplierCategories: Array<{ id: string; name: string }>;
  products: Array<{ id: string; name: string; code: string | null; unit: string }>; productCategories: Array<{ id: string; name: string }>;
  materials: Array<{ id: string; name: string }>; units: string[]; currencies: string[];
};

// Filtre anahtarları (adres çubuğunda saklanır; sayfa paylaşılabilir, geri tuşu çalışır)
const LIST_KEYS = ['customerIds', 'customerCategoryIds', 'supplierIds', 'supplierCategoryIds', 'productIds', 'productCategoryIds', 'materialIds', 'units', 'currencies'] as const;
const NONE = '__none__';

function useReportState() {
  const sp = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const get = (k: string) => sp?.get(k) ?? '';
  const list = (k: string) => get(k).split(',').filter(Boolean);
  const preset = (get('preset') || 'month') as PeriodPreset;
  const def = presetRange(preset === 'custom' ? 'month' : preset);
  const state = {
    side: (get('side') === 'purchases' ? 'purchases' : 'sales') as Side,
    groupBy: get('groupBy') || 'product',
    preset,
    from: preset === 'custom' ? get('from') || def.from : def.from,
    to: preset === 'custom' ? get('to') || def.to : def.to,
    payment: get('payment'),
    rateMode: get('rateMode') === 'today' ? 'today' : 'doc',
    target: (['USD', 'EUR'].includes(get('target')) ? get('target') : 'TRY') as 'TRY' | 'USD' | 'EUR',
    bucket: get('bucket'),
    sort: get('sort') || 'revenueTarget',
    dir: get('dir') === 'asc' ? 'asc' : 'desc',
    page: Math.max(1, Number(get('page')) || 1),
    lists: Object.fromEntries(LIST_KEYS.map(k => [k, list(k)])) as Record<(typeof LIST_KEYS)[number], string[]>,
  };
  const set = useCallback((patch: Record<string, string | string[] | number | null>, keepPage = false) => {
    const next = new URLSearchParams(sp?.toString() ?? '');
    for (const [k, v] of Object.entries(patch)) {
      const s = Array.isArray(v) ? v.join(',') : v == null ? '' : String(v);
      if (s) next.set(k, s); else next.delete(k);
    }
    if (!keepPage) next.delete('page');
    router.replace(`${pathname}?${next.toString()}`, { scroll: false });
  }, [sp, router, pathname]);
  return { state, set, query: sp?.toString() ?? '' };
}

/** API sorgusu: dönem her zaman açık tarihlerle gönderilir */
function apiQuery(s: ReturnType<typeof useReportState>['state'], extra: Record<string, string> = {}) {
  const q = new URLSearchParams({ side: s.side, groupBy: s.groupBy, from: s.from, to: s.to, rateMode: s.rateMode, target: s.target });
  if (s.payment) q.set('payment', s.payment);
  if (s.bucket) q.set('bucket', s.bucket);
  for (const k of LIST_KEYS) if (s.lists[k].length) q.set(k, s.lists[k].join(','));
  for (const [k, v] of Object.entries(extra)) q.set(k, v);
  return q.toString();
}

const json = async (url: string) => { const r = await fetch(url); const d = await r.json().catch(() => ({})); if (!r.ok) throw new Error(d?.error || 'Rapor yüklenemedi'); return d; };

function Report() {
  const { state: s, set } = useReportState();
  const [showFilters, setShowFilters] = useState(false);
  const [options, setOptions] = useState<Options | null>(null);
  const [report, setReport] = useState<any>(null);
  const [rows, setRows] = useState<any>(null);
  const [topRev, setTopRev] = useState<any[]>([]);
  const [topQty, setTopQty] = useState<{ unit: string; rows: any[] } | null>(null);
  const [qtyUnit, setQtyUnit] = useState<string>('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [detail, setDetail] = useState<{ key: string; name: string; docs: any[] | null } | null>(null);
  const [saved, setSaved] = useState<Array<{ id: string; name: string; params: Record<string, string> }>>([]);
  const [exporting, setExporting] = useState<'' | 'xlsx' | 'pdf'>('');

  const base = apiQuery(s);
  const target = s.target;
  const isSales = s.side === 'sales';

  useEffect(() => { json('/api/reports/options').then(setOptions).catch(() => {}); }, []);
  const loadSaved = useCallback(() => { json('/api/reports/saved?kind=sales-purchases').then(setSaved).catch(() => {}); }, []);
  useEffect(loadSaved, [loadSaved]);

  // Özet ve grafikler
  useEffect(() => {
    let alive = true;
    setLoading(true); setError('');
    json(`/api/reports/sales-purchases?${base}`)
      .then(d => { if (alive) { setReport(d); const u = d.summary.qtyByUnit[0]?.unit ?? ''; setQtyUnit(prev => (d.summary.qtyByUnit.some((x: any) => x.unit === prev) ? prev : u)); } })
      .catch(e => alive && setError(e.message))
      .finally(() => alive && setLoading(false));
    json(`/api/reports/sales-purchases/rows?${base}&sort=revenueTarget&dir=desc&pageSize=10`).then(d => alive && setTopRev(d.rows)).catch(() => {});
    return () => { alive = false; };
  }, [base]);

  // En çok satan (miktar): seçili birimde
  useEffect(() => {
    if (!qtyUnit) { setTopQty(null); return; }
    let alive = true;
    const q = new URLSearchParams(base); q.set('units', qtyUnit);
    json(`/api/reports/sales-purchases/rows?${q}&sort=qty&dir=desc&pageSize=10`).then(d => alive && setTopQty({ unit: qtyUnit, rows: d.rows })).catch(() => {});
    return () => { alive = false; };
  }, [base, qtyUnit]);

  // Tablo (sunucuda sıralama ve sayfalama)
  useEffect(() => {
    let alive = true;
    json(`/api/reports/sales-purchases/rows?${base}&sort=${s.sort}&dir=${s.dir}&page=${s.page}&pageSize=50`).then(d => alive && setRows(d)).catch(e => alive && setError(e.message));
    return () => { alive = false; };
  }, [base, s.sort, s.dir, s.page]);

  const openDetail = async (key: string, name: string) => {
    setDetail({ key, name, docs: null });
    try { setDetail({ key, name, docs: await json(`/api/reports/sales-purchases/docs?${base}&key=${encodeURIComponent(key)}`) }); }
    catch { setDetail({ key, name, docs: [] }); }
  };

  // Seçenek etiketleri ve aktif filtre etiketleri
  const opt = useMemo(() => {
    const m = (a?: Array<{ id: string; name: string; code?: string | null }>, none?: string): Option[] =>
      [...(none ? [{ id: NONE, label: none }] : []), ...(a ?? []).map(x => ({ id: x.id, label: x.code ? `${x.code} · ${x.name}` : x.name }))];
    return {
      customerIds: m(options?.customers), customerCategoryIds: m(options?.customerCategories, 'Kategorisiz'),
      supplierIds: m(options?.suppliers), supplierCategoryIds: m(options?.supplierCategories, 'Kategorisiz'),
      productIds: m(options?.products), productCategoryIds: m(options?.productCategories, 'Kategorisiz'), materialIds: m(options?.materials),
      units: (options?.units ?? []).map(u => ({ id: u, label: u })), currencies: (options?.currencies ?? []).map(c => ({ id: c, label: c })),
    } as Record<(typeof LIST_KEYS)[number], Option[]>;
  }, [options]);
  const LABEL: Record<(typeof LIST_KEYS)[number], string> = {
    customerIds: 'Müşteri', customerCategoryIds: 'Müşteri kategorisi', supplierIds: 'Tedarikçi', supplierCategoryIds: 'Tedarikçi kategorisi',
    productIds: 'Ürün', productCategoryIds: 'Ürün kategorisi', materialIds: 'Hammadde', units: 'Birim', currencies: 'Döviz',
  };
  const visibleKeys = (isSales
    ? ['customerIds', 'customerCategoryIds', 'productIds', 'productCategoryIds', 'units', 'currencies']
    : ['supplierIds', 'supplierCategoryIds', 'productIds', 'materialIds', 'productCategoryIds', 'units', 'currencies']) as Array<(typeof LIST_KEYS)[number]>;
  const chips = [
    ...visibleKeys.flatMap(k => s.lists[k].map(id => ({
      key: `${k}:${id}`, label: `${LABEL[k]}: ${opt[k].find(o => o.id === id)?.label ?? id}`,
      onRemove: () => set({ [k]: s.lists[k].filter(x => x !== id) }),
    }))),
    ...(s.payment ? [{ key: 'payment', label: `Ödeme: ${PAYMENT_LABELS[s.payment]}`, onRemove: () => set({ payment: null }) }] : []),
    ...(s.rateMode === 'today' ? [{ key: 'rate', label: 'Bugünün kuru', onRemove: () => set({ rateMode: null }) }] : []),
    ...(s.target !== 'TRY' ? [{ key: 'target', label: `Genel toplam: ${s.target}`, onRemove: () => set({ target: null }) }] : []),
  ];
  const clearAll = () => set({ ...Object.fromEntries(LIST_KEYS.map(k => [k, null])), payment: null, rateMode: null, target: null });

  const periodText = `${formatDate(`${s.from}T12:00:00Z`)} – ${formatDate(`${s.to}T12:00:00Z`)}`;
  const filterLines = () => [`Dönem: ${periodText}`, `Rapor: ${isSales ? 'Satış' : 'Alış'} · ${GROUP_LABELS[s.side].find(g => g.value === s.groupBy)?.label ?? ''}`, ...chips.map(c => c.label)];

  const doExport = async (kind: 'xlsx' | 'pdf') => {
    if (!report) return;
    setExporting(kind);
    try {
      const all = await json(`/api/reports/sales-purchases/rows?${base}&sort=${s.sort}&dir=${s.dir}&pageSize=all`);
      const mod = await import('@/lib/reports/export');
      const input = { title: `${isSales ? 'Satış' : 'Alış'} raporu ${s.from} ${s.to}`, filters: filterLines(), rateNote: report.rates.note, summary: report.summary, rows: all.rows, target, side: s.side };
      if (kind === 'xlsx') await mod.exportExcel(input); else await mod.exportPdf(input);
    } catch (e: any) { alert(e?.message || 'Dışa aktarılamadı'); } finally { setExporting(''); }
  };

  const saveFavorite = async () => {
    const name = prompt('Bu filtre seti hangi adla kaydedilsin?', `${isSales ? 'Satış' : 'Alış'} · ${PRESET_NAME[s.preset] ?? ''}`);
    if (!name?.trim()) return;
    const params: Record<string, string> = {};
    new URLSearchParams(window.location.search).forEach((v, k) => { if (k !== 'page') params[k] = v; });
    const r = await fetch('/api/reports/saved', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: name.trim(), kind: 'sales-purchases', params }) });
    if (!r.ok) { alert((await r.json().catch(() => ({})))?.error || 'Kaydedilemedi'); return; }
    loadSaved();
  };
  const applySaved = (p: Record<string, string>) => set({ ...Object.fromEntries(['side', 'groupBy', 'preset', 'from', 'to', 'payment', 'rateMode', 'target', 'bucket', 'sort', 'dir', ...LIST_KEYS].map(k => [k, p[k] ?? null])) });
  const removeSaved = async (id: string) => { await fetch(`/api/reports/saved/${id}`, { method: 'DELETE' }); loadSaved(); };

  const sum = report?.summary;
  const sortBy = (k: string) => set({ sort: k, dir: s.sort === k && s.dir === 'desc' ? 'asc' : 'desc' });
  const Th = ({ k, children, right }: { k?: string; children: React.ReactNode; right?: boolean }) => (
    <th className={`px-3 py-2 font-medium text-ink-500 whitespace-nowrap ${right ? 'text-right' : 'text-left'}`}>
      {k ? (
        <button type="button" onClick={() => sortBy(k)} className="hover:text-brand-700" data-testid={`sort-${k}`}>
          {children}{s.sort === k ? (s.dir === 'desc' ? ' ▼' : ' ▲') : ''}
        </button>
      ) : children}
    </th>
  );
  const groupLabel = GROUP_LABELS[s.side];
  const isProduct = s.groupBy === 'product';

  return (
    <div className="space-y-4">
      <BackLink href="/raporlar" label="Raporlar" />
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div>
          <h1 className="page-title">Satış ve Alış Raporu</h1>
          <p className="text-sm text-ink-500 mt-1">{periodText}{report ? ` · ${report.rates.note}` : ''}</p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <button type="button" onClick={() => doExport('xlsx')} disabled={!!exporting || !report} data-testid="report-export-xlsx"
            className="flex items-center gap-1.5 px-3 py-2 text-sm rounded-lg border border-ink-200 bg-white hover:bg-ink-50 disabled:opacity-50">
            {exporting === 'xlsx' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />} Excel
          </button>
          <button type="button" onClick={() => doExport('pdf')} disabled={!!exporting || !report} data-testid="report-export-pdf"
            className="flex items-center gap-1.5 px-3 py-2 text-sm rounded-lg border border-ink-200 bg-white hover:bg-ink-50 disabled:opacity-50">
            {exporting === 'pdf' ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileText className="w-4 h-4" />} PDF
          </button>
        </div>
      </div>

      {/* Sekme ve listeleme */}
      <div className="flex items-center gap-2 flex-wrap">
        <div className="flex rounded-lg border border-ink-200 bg-white p-0.5" role="tablist" data-testid="report-side">
          {([['sales', 'Satış'], ['purchases', 'Alış']] as const).map(([k, l]) => (
            <button key={k} type="button" role="tab" aria-selected={s.side === k}
              onClick={() => set({ side: k, groupBy: 'product', customerIds: null, customerCategoryIds: null, supplierIds: null, supplierCategoryIds: null, materialIds: null, payment: null })}
              className={`px-4 py-1.5 rounded-md text-sm font-medium ${s.side === k ? 'bg-brand-700 text-white' : 'text-ink-600 hover:bg-ink-50'}`}>{l}</button>
          ))}
        </div>
        <label className="flex items-center gap-2 text-sm text-ink-600">
          Listele
          <select value={s.groupBy} onChange={e => set({ groupBy: e.target.value })} data-testid="report-group"
            className="px-2.5 py-1.5 border border-ink-200 rounded-lg text-sm bg-white">
            {groupLabel.map(g => <option key={g.value} value={g.value}>{g.label}</option>)}
          </select>
        </label>
        {saved.length > 0 && (
          <div className="flex items-center gap-1.5 flex-wrap" data-testid="report-saved">
            {saved.map(x => (
              <span key={x.id} className="inline-flex items-center rounded-lg border border-amber-200 bg-amber-50 text-amber-800 text-xs">
                <button type="button" onClick={() => applySaved(x.params)} className="flex items-center gap-1 pl-2 pr-1 py-1"><Star className="w-3 h-3" />{x.name}</button>
                <button type="button" onClick={() => removeSaved(x.id)} aria-label={`${x.name} kaydını sil`} className="px-1 py-1 hover:text-red-600"><Trash2 className="w-3 h-3" /></button>
              </span>
            ))}
          </div>
        )}
        <button type="button" onClick={saveFavorite} data-testid="report-save" className="flex items-center gap-1 text-sm text-brand-700 hover:underline ml-auto">
          <Star className="w-4 h-4" /> Favori olarak kaydet
        </button>
      </div>

      {/* Filtreler */}
      <div className="card p-4 space-y-3">
        <PeriodPicker preset={s.preset} from={s.from} to={s.to} onChange={v => set({ preset: v.preset, from: v.preset === 'custom' ? v.from : null, to: v.preset === 'custom' ? v.to : null })} />
        {/* B-11: dönem her zaman görünür; diğer filtreler "Filtreler" düğmesinin altında */}
        <button type="button" onClick={() => setShowFilters(v => !v)} data-testid="filters-toggle" aria-expanded={showFilters}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-ink-200 bg-white hover:bg-ink-50 text-sm font-medium text-ink-700">
          Filtreler{chips.length ? ` (${chips.length})` : ''} <span aria-hidden className="text-ink-400">{showFilters ? '▴' : '▾'}</span>
        </button>
        {showFilters && <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-8 gap-2" data-testid="filters-panel">
          {visibleKeys.map(k => (
            <MultiSelect key={k} label={LABEL[k]} options={opt[k]} value={s.lists[k]} onChange={v => set({ [k]: v })} testId={`filter-${k}`} />
          ))}
          <select value={s.payment} onChange={e => set({ payment: e.target.value || null })} data-testid="filter-payment"
            className="px-3 py-2 rounded-lg border border-ink-200 text-sm bg-white">
            <option value="">Ödeme durumu</option>
            {Object.entries(PAYMENT_LABELS).filter(([k]) => isSales || k !== 'overdue').map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
          <select value={`${s.rateMode}:${s.target}`} onChange={e => { const [m, t] = e.target.value.split(':'); set({ rateMode: m === 'today' ? 'today' : null, target: t === 'TRY' ? null : t }); }}
            data-testid="filter-rate" className="px-3 py-2 rounded-lg border border-ink-200 text-sm bg-white">
            {(['TRY', 'USD', 'EUR'] as const).flatMap(t => [
              <option key={`doc:${t}`} value={`doc:${t}`}>{t} · belge tarihi kuru</option>,
              <option key={`today:${t}`} value={`today:${t}`}>{t} · bugünün kuru</option>,
            ])}
          </select>
        </div>}
        <FilterChips chips={chips} onClear={clearAll} />
      </div>

      {error && <div role="alert" className="bg-red-50 border border-red-200 text-red-700 rounded-lg px-3 py-2.5 text-sm">{error}</div>}

      {/* Özet kartları */}
      {loading && !report ? (
        <div className="flex justify-center py-16"><Loader2 className="w-6 h-6 animate-spin text-ink-400" /></div>
      ) : sum && (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3" data-testid="report-cards">
            <div className="card p-4 bg-brand-700 border-brand-700 text-white">
              <p className="text-xs uppercase tracking-wide text-brand-100">{isSales ? 'Toplam satış' : 'Toplam alış'} ({target} karşılığı)</p>
              <p className="text-2xl font-semibold mt-1" data-testid="report-total">{fmtMoney(sum.total.net, target)}</p>
              <p className="text-xs text-brand-100 mt-1">KDV dahil {fmtMoney(sum.total.gross, target)} · önceki döneme göre {fmtPct(sum.change.totalNet)}</p>
            </div>
            {sum.byCurrency.map((c: any) => (
              <div key={c.currency} className="card p-4" data-testid={`report-currency-${c.currency}`}>
                <p className="text-xs uppercase tracking-wide text-ink-500">{c.currency} ile</p>
                <p className="text-xl font-semibold text-ink-900 mt-1">{fmtMoney(c.net, c.currency)}</p>
                <p className="text-xs text-ink-500 mt-1">KDV dahil {fmtMoney(c.gross, c.currency)}{c.returnsNet ? ` · iade ${fmtMoney(c.returnsNet, c.currency)}` : ''}</p>
              </div>
            ))}
            {sum.qtyByUnit.map((q: any) => (
              <div key={q.unit} className="card p-4" data-testid={`report-qty-${q.unit}`}>
                <p className="text-xs uppercase tracking-wide text-ink-500">{isSales ? 'Satılan' : 'Alınan'} ({q.unit})</p>
                <p className="text-xl font-semibold text-ink-900 mt-1">{fmtQty(q.qty, q.unit)}</p>
                <p className="text-xs text-ink-500 mt-1">önceki döneme göre {fmtPct(sum.change.qtyByUnit.find((x: any) => x.unit === q.unit)?.pct ?? null)}</p>
              </div>
            ))}
            <div className="card p-4">
              <p className="text-xs uppercase tracking-wide text-ink-500">Belge / {isSales ? 'müşteri' : 'tedarikçi'}</p>
              <p className="text-xl font-semibold text-ink-900 mt-1">{sum.docCount} / {sum.partyCount}</p>
              <p className="text-xs text-ink-500 mt-1">{sum.returnCount ? `${sum.returnCount} iade · ` : ''}önceki döneme göre {fmtPct(sum.change.docCount)}</p>
            </div>
          </div>
          {(report.rates.missingDays.length > 0 || !isSales) && (
            <p className="text-xs text-ink-500" data-testid="report-rate-note">
              {report.rates.missingDays.length > 0 && <>Bazı günler için TCMB kuru bulunamadı, firmanın kayıtlı kuru kullanıldı ({report.rates.missingDays.slice(0, 5).map((d: string) => formatDate(`${d}T12:00:00Z`)).join(', ')}{report.rates.missingDays.length > 5 ? '…' : ''}). </>}
              {!isSales && 'Alışlarda KDV ayrı tutulmadığı için KDV dahil ve hariç tutarlar aynıdır.'}
            </p>
          )}

          {/* Grafikler */}
          <div className="grid grid-cols-1 xl:grid-cols-3 gap-3">
            <div className="card p-4 xl:col-span-2">
              <div className="flex items-center justify-between gap-2 mb-2">
                <h2 className="font-semibold text-ink-800">Trend ({target})</h2>
                <div className="flex rounded-lg border border-ink-200 p-0.5">
                  {([['day', 'Gün'], ['week', 'Hafta'], ['month', 'Ay']] as const).map(([k, l]) => (
                    <button key={k} type="button" onClick={() => set({ bucket: k }, true)}
                      className={`px-2.5 py-0.5 rounded-md text-xs font-medium ${report.bucket === k ? 'bg-ink-800 text-white' : 'text-ink-600'}`}>{l}</button>
                  ))}
                </div>
              </div>
              <TrendChart data={report.trend} bucket={report.bucket} target={target} />
            </div>
            <div className="card p-4">
              <h2 className="font-semibold text-ink-800 mb-3">Döviz dağılımı</h2>
              <CurrencyMix data={report.currencyMix} target={target} />
            </div>
            <div className="card p-4">
              <h2 className="font-semibold text-ink-800 mb-3">İlk 10 · tutar</h2>
              <TopList mode="revenue" target={target} rows={topRev.map(r => ({ key: r.key, name: r.name, value: r.revenueTarget }))} />
            </div>
            <div className="card p-4 xl:col-span-2">
              <div className="flex items-center justify-between gap-2 mb-3">
                <h2 className="font-semibold text-ink-800">İlk 10 · miktar</h2>
                {sum.qtyByUnit.length > 1 && (
                  <div className="flex rounded-lg border border-ink-200 p-0.5">
                    {sum.qtyByUnit.map((q: any) => (
                      <button key={q.unit} type="button" onClick={() => setQtyUnit(q.unit)}
                        className={`px-2.5 py-0.5 rounded-md text-xs font-medium ${qtyUnit === q.unit ? 'bg-ink-800 text-white' : 'text-ink-600'}`}>{q.unit}</button>
                    ))}
                  </div>
                )}
              </div>
              <TopList mode="qty" target={target} rows={(topQty?.rows ?? []).filter((r: any) => r.qty != null).map((r: any) => ({ key: r.key, name: r.name, value: r.qty, unit: r.unit }))} />
            </div>
          </div>
        </>
      )}

      {/* Tablo */}
      {rows && (
        <div className="card overflow-hidden">
          {/* B-10: telefonda satırlar kart olarak (ad, miktar, tutar, pay) */}
          <div className="sm:hidden divide-y divide-ink-100" data-testid="mobile-cards">
            {rows.rows.length === 0 && <p className="px-4 py-10 text-center text-ink-400 text-sm">Bu filtrelerle kayıt yok.</p>}
            {rows.rows.map((r: any) => (
              <button key={r.key} type="button" onClick={() => openDetail(r.key, r.name)} className="w-full text-left px-4 py-3 hover:bg-brand-50/40">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-medium text-ink-800 truncate">{isProduct && r.code ? `${r.code} · ` : ''}{r.name}</p>
                    <p className="text-xs text-ink-500 mt-0.5">{r.qty != null ? fmtQty(r.qty, r.unit) : r.qtyByUnit.map((q: any) => fmtQty(q.qty, q.unit)).join(' · ') || '—'} · {r.docCount} belge</p>
                  </div>
                  <div className="text-right flex-shrink-0">
                    <p className={`font-semibold tabular-nums ${r.revenueTarget < 0 ? 'text-red-600' : 'text-ink-800'}`}>{fmtMoney(r.revenueTarget, target)}</p>
                    <p className="text-xs text-ink-400">%{r.share.toLocaleString('tr-TR')}</p>
                  </div>
                </div>
              </button>
            ))}
          </div>
          <div className="hidden sm:block overflow-x-auto">
            <table className="w-full text-sm" data-testid="report-table">
              <thead className="bg-ink-50 border-b border-ink-200">
                <tr>
                  {isProduct && <Th k="code">Kod</Th>}
                  <Th k="name">{isProduct ? (isSales ? 'Ürün' : 'Ürün / hammadde') : groupLabel.find(g => g.value === s.groupBy)?.label.replace(' göre', '').replace('ya', '').trim()}</Th>
                  {s.groupBy !== 'customerCategory' && s.groupBy !== 'supplierCategory' && <Th k="category">Kategori</Th>}
                  <Th k="unit">Birim</Th>
                  <Th k="qty" right>Miktar</Th>
                  <Th right>Ort. birim fiyat</Th>
                  <Th right>Tutar (döviz)</Th>
                  <Th k="revenueTarget" right>{target} karşılığı</Th>
                  <Th k="share" right>Pay</Th>
                  <Th k="docCount" right>{isSales ? 'Fatura / sipariş' : 'Belge'}</Th>
                </tr>
              </thead>
              <tbody>
                {rows.rows.length === 0 && <tr><td colSpan={10} className="px-3 py-10 text-center text-ink-400">Bu filtrelerle kayıt yok.</td></tr>}
                {rows.rows.map((r: any) => (
                  <tr key={r.key} onClick={() => openDetail(r.key, r.name)} className="border-b border-ink-100 hover:bg-brand-50/40 cursor-pointer" data-testid="report-row">
                    {isProduct && <td className="px-3 py-2 text-ink-500 whitespace-nowrap">{r.code ?? ''}</td>}
                    <td className="px-3 py-2 font-medium text-ink-800 min-w-[160px]">{r.name}</td>
                    {s.groupBy !== 'customerCategory' && s.groupBy !== 'supplierCategory' && <td className="px-3 py-2 text-ink-600">{r.category ?? '—'}</td>}
                    <td className="px-3 py-2 text-ink-600">{r.unit ?? (r.qtyByUnit.length > 1 ? 'karışık' : '—')}</td>
                    <td className={`px-3 py-2 text-right whitespace-nowrap ${(r.qty ?? 0) < 0 ? 'text-red-600' : ''}`}>
                      {r.qty != null ? fmtQty(r.qty) : r.qtyByUnit.map((q: any) => fmtQty(q.qty, q.unit)).join(' · ') || '—'}
                    </td>
                    <td className="px-3 py-2 text-right whitespace-nowrap text-ink-600">{r.byCurrency.map((c: any) => c.avgUnitPrice != null ? fmtMoney(c.avgUnitPrice, c.currency) : '—').join(' · ')}</td>
                    <td className="px-3 py-2 text-right whitespace-nowrap">{r.byCurrency.map((c: any) => <div key={c.currency} className={c.net < 0 ? 'text-red-600' : ''}>{fmtMoney(c.net, c.currency)}</div>)}</td>
                    <td className={`px-3 py-2 text-right whitespace-nowrap font-medium ${r.revenueTarget < 0 ? 'text-red-600' : 'text-ink-800'}`}>{fmtMoney(r.revenueTarget, target)}</td>
                    <td className="px-3 py-2 text-right text-ink-600">%{r.share.toLocaleString('tr-TR')}</td>
                    <td className="px-3 py-2 text-right text-ink-600">{r.docCount}{isSales ? ` / ${r.orderCount}` : ''}</td>
                  </tr>
                ))}
              </tbody>
              {rows.rows.length > 0 && (
                <tfoot className="bg-ink-50 text-ink-700" data-testid="report-subtotals">
                  {rows.subtotals.byUnit.map((u: any) => (
                    <tr key={`u-${u.unit}`} className="border-t border-ink-200">
                      <td colSpan={isProduct ? 3 : 2} className="px-3 py-1.5 font-medium">Ara toplam · {u.unit}</td>
                      <td className="px-3 py-1.5 text-right font-medium" colSpan={2}>{fmtQty(u.qty, u.unit)}</td>
                      <td colSpan={5} />
                    </tr>
                  ))}
                  {rows.subtotals.byCurrency.map((c: any) => (
                    <tr key={`c-${c.currency}`} className="border-t border-ink-200">
                      <td colSpan={isProduct ? 3 : 2} className="px-3 py-1.5 font-medium">Ara toplam · {c.currency}</td>
                      <td colSpan={3} />
                      <td className="px-3 py-1.5 text-right font-medium">{fmtMoney(c.net, c.currency)}</td>
                      <td colSpan={3} />
                    </tr>
                  ))}
                  <tr className="border-t border-ink-300">
                    <td colSpan={isProduct ? 3 : 2} className="px-3 py-2 font-semibold">Genel toplam</td>
                    <td colSpan={4} />
                    <td className="px-3 py-2 text-right font-semibold">{fmtMoney(rows.subtotals.revenueTarget, target)}</td>
                    <td colSpan={2} />
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
          <div className="p-3 border-t border-ink-100">
            <Pager page={rows.page} totalPages={Math.ceil(rows.total / rows.pageSize)} total={rows.total} onChange={p => set({ page: p }, true)} />
          </div>
        </div>
      )}

      {/* Satır detayı: belge kalemleri */}
      {detail && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/30" onClick={() => setDetail(null)}>
          <div className="w-full max-w-3xl h-full bg-white shadow-xl flex flex-col" onClick={e => e.stopPropagation()} data-testid="report-detail">
            <div className="flex items-center justify-between gap-2 p-4 border-b border-ink-200">
              <div className="min-w-0">
                <p className="text-xs text-ink-500">{periodText}</p>
                <h2 className="font-semibold text-ink-900 truncate">{detail.name}</h2>
              </div>
              <button type="button" onClick={() => setDetail(null)} aria-label="Kapat" className="p-2 rounded-lg hover:bg-ink-100"><X className="w-5 h-5" /></button>
            </div>
            <div className="flex-1 overflow-auto">
              {!detail.docs ? <div className="flex justify-center py-12"><Loader2 className="w-6 h-6 animate-spin text-ink-400" /></div> : (
                <table className="w-full text-sm">
                  <thead className="bg-ink-50 sticky top-0"><tr className="text-ink-500">
                    <th className="px-3 py-2 text-left font-medium">Tarih</th><th className="px-3 py-2 text-left font-medium">Belge</th>
                    <th className="px-3 py-2 text-left font-medium">{isProduct ? (isSales ? 'Müşteri' : 'Tedarikçi') : 'Kalem'}</th>
                    <th className="px-3 py-2 text-right font-medium">Miktar</th><th className="px-3 py-2 text-right font-medium">Birim fiyat</th>
                    <th className="px-3 py-2 text-right font-medium">Tutar</th><th className="px-3 py-2 text-right font-medium">{target}</th>
                  </tr></thead>
                  <tbody>
                    {detail.docs.length === 0 && <tr><td colSpan={7} className="px-3 py-8 text-center text-ink-400">Kayıt yok.</td></tr>}
                    {detail.docs.map((d: any, i: number) => (
                      <tr key={i} className="border-b border-ink-100">
                        <td className="px-3 py-2 whitespace-nowrap">{formatDate(d.date)}</td>
                        <td className="px-3 py-2 whitespace-nowrap"><Link href={d.href} className="text-brand-700 hover:underline">{d.docNo || '—'}</Link>{d.isReturn && <span className="ml-1 text-xs text-red-600">iade</span>}</td>
                        <td className="px-3 py-2 truncate max-w-[180px]">{isProduct ? d.party : d.item}</td>
                        <td className={`px-3 py-2 text-right whitespace-nowrap ${d.qty < 0 ? 'text-red-600' : ''}`}>{d.unit ? fmtQty(d.qty, d.unit) : '—'}</td>
                        <td className="px-3 py-2 text-right whitespace-nowrap">{d.unitPrice != null && d.unit ? fmtMoney(Math.abs(d.unitPrice), d.currency) : '—'}</td>
                        <td className={`px-3 py-2 text-right whitespace-nowrap ${d.net < 0 ? 'text-red-600' : ''}`}>{fmtMoney(d.net, d.currency)}</td>
                        <td className="px-3 py-2 text-right whitespace-nowrap" title={d.currency !== 'TRY' ? `Kur ${d.rate.toLocaleString('tr-TR')}${d.rateFallback ? ' (firma kuru)' : ''}` : undefined}>{fmtMoney(d.netTarget, target)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

const PRESET_NAME: Record<string, string> = { today: 'Bugün', week: 'Bu hafta', month: 'Bu ay', lastMonth: 'Geçen ay', quarter: 'Bu çeyrek', year: 'Bu yıl', lastYear: 'Geçen yıl', custom: 'Özel' };

export default function SalesPurchasesReportPage() {
  return <AppShell><Suspense fallback={null}><Report /></Suspense></AppShell>;
}
