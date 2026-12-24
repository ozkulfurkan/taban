'use client';

// Müşteri satış ve kârlılığı (lib/reports/customers.ts). Tutarlar TL, KDV hariç; iadeler düşülmüş.
import { Fragment, Suspense, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useSession } from 'next-auth/react';
import AppShell from '@/app/components/app-shell';
import { AlertTriangle, ArrowLeft, ChevronDown, Download, Loader2, Search } from '@/app/components/icons';
import { canSeePage } from '@/lib/access';
import { inTab, sortRows, SORT_LABELS, TABS, type CustomerProduct, type CustomerReport, type CustomerRow, type CustomerSort, type Tab } from '@/lib/reports/customer-rows';
import { presetRange, type PeriodPreset } from '@/lib/reports/period';
import { fmtMoney, fmtPct, fmtQty } from '@/lib/reports/registry';
import { PeriodPicker } from '../components/filters';

const tl = (n: number) => fmtMoney(n, 'TL');
const day = (d: string) => d.split('-').reverse().join('.');
const EMPTY: Record<Tab, string> = {
  all: 'Bu dönemde satış yok.', down: 'Önceki döneme göre satışı azalan müşteri yok.', lost: 'Önceki dönem alıp bu dönem hiç almayan müşteri yok.',
};

export default function CustomerReportPage() {
  return <Suspense fallback={null}><Customers /></Suspense>;
}

const Change = ({ r }: { r: Pick<CustomerRow, 'change' | 'net'> }) => (r.change === null
  ? <span className="text-ink-500">{r.net > 0 ? 'yeni' : '—'}</span>
  : <span className={r.change < 0 ? 'text-red-700' : r.change > 0 ? 'text-emerald-700' : 'text-ink-500'}>{fmtPct(r.change)}</span>);

const unknownText = (r: CustomerRow) => (r.profit === null || r.unknown <= 0 || r.net <= 0 ? null
  : `Maliyeti bilinmeyen satış: %${Math.min(100, Math.max(1, Math.round((r.unknown / r.net) * 100)))}`);

function Customers() {
  const user = useSession().data?.user as any;
  const [period, setPeriod] = useState<{ preset: PeriodPreset; from: string; to: string }>({ preset: 'year', ...presetRange('year') });
  const [data, setData] = useState<CustomerReport | null>(null);
  const [error, setError] = useState('');
  const [tab, setTab] = useState<Tab>('all');
  const [sort, setSort] = useState<CustomerSort>('net');
  const [q, setQ] = useState('');
  const [open, setOpen] = useState('');
  const [products, setProducts] = useState<Record<string, CustomerProduct[] | 'error'>>({});
  const { from, to } = period;

  useEffect(() => {
    let live = true;
    setData(null); setError(''); setOpen(''); setProducts({});
    fetch(`/api/reports/customers?from=${from}&to=${to}`).then(async r => { const j = await r.json(); if (!r.ok) throw new Error(j.error); if (live) setData(j); })
      .catch(e => { if (live) setError(e?.message || 'Rapor yüklenemedi'); });
    return () => { live = false; };
  }, [from, to]);
  useEffect(() => {
    if (!open || !data) return;
    let live = true;
    fetch(`/api/reports/customers?from=${data.from}&to=${data.to}&customerId=${open}`).then(async r => { if (!r.ok) throw new Error(); const j = await r.json(); if (live) setProducts(p => ({ ...p, [open]: j.products })); })
      .catch(() => { if (live) setProducts(p => ({ ...p, [open]: 'error' })); });
    return () => { live = false; };
  }, [open, data]);

  const rows = useMemo(() => {
    const t = q.trim().toLocaleLowerCase('tr');
    return sortRows((data?.rows ?? []).filter(r => inTab(r, tab) && (!t || r.name.toLocaleLowerCase('tr').includes(t))), sort);
  }, [data, tab, sort, q]);
  const count = (k: Tab) => data?.rows.filter(r => inTab(r, k)).length ?? 0;
  const canCustomer = canSeePage(user, '/customers');
  const prevText = data ? `${day(data.prevFrom)} – ${day(data.prevTo)}` : '';
  const notes = data ? [
    `Dönem: ${day(data.from)} – ${day(data.to)}. Önceki dönem: ${prevText}.`,
    'Tutarlar TL ve KDV hariçtir; dövizli satışlar belge günü kuruyla çevrilir. İadeler düşülmüştür; taslak ve iptal satışlar girmez.',
    'Maliyet bugünkü fiyatlarla hesaplanır: önce ürünün reçetesi, yoksa son alış fiyatı. Maliyeti bilinmeyen satış kâra katılmaz.',
    'Kâr brüttür: kira, maaş gibi genel giderler müşterilere dağıtılmaz.',
  ] : [];
  const excel = async () => { const { exportCustomersExcel } = await import('@/lib/reports/export'); await exportCustomersExcel({ from: data!.from, to: data!.to, notes, rows }); };

  const name = (r: CustomerRow) => (canCustomer ? <Link href={`/customers/${r.id}`} className="font-medium text-ink-900 hover:underline">{r.name}</Link> : <span className="font-medium text-ink-900">{r.name}</span>);
  const toggle = (r: CustomerRow) => (r.docs > 0 || r.net !== 0 ? (
    <button type="button" onClick={() => setOpen(o => (o === r.id ? '' : r.id))} aria-expanded={open === r.id} aria-label={`${r.name}: ürünler`} data-testid={`customer-open-${r.id}`}
      className="p-2 -m-1 rounded text-ink-500 hover:text-brand-700"><ChevronDown className={`w-4 h-4 transition-transform ${open === r.id ? 'rotate-180' : ''}`} /></button>
  ) : null);
  const profit = (r: CustomerRow) => (r.profit === null ? <span className="text-ink-500">—</span>
    : <span className={r.profit < 0 ? 'text-red-700' : ''}>{tl(r.profit)}{r.margin !== null && <span className="text-ink-500 font-normal"> · %{r.margin.toLocaleString('tr-TR')}</span>}</span>);
  const detail = (r: CustomerRow) => {
    const list = products[r.id];
    if (!list) return <p className="flex items-center gap-2 text-sm text-ink-500"><Loader2 className="w-4 h-4 animate-spin" /> Ürünler yükleniyor</p>;
    if (list === 'error') return <p className="text-sm text-red-700">Ürünler yüklenemedi. Satırı kapatıp yeniden açın.</p>;
    return (
      <ul className="divide-y divide-ink-100 text-sm" data-testid="customer-products">
        {list.map(p => (
          <li key={p.key} className="py-2 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5">
            <span className="min-w-0 text-ink-800">{p.name} <span className="text-ink-500">· {fmtQty(p.qty, p.unit)}</span></span>
            <span className="tabular-nums text-ink-700">Satış {tl(p.sales)} · {p.cost === null ? <span className="text-ink-500">maliyeti bilinmiyor</span> : <>Maliyet {tl(p.cost)} · <span className={p.profit! < 0 ? 'text-red-700' : 'font-medium text-ink-900'}>Kâr {tl(p.profit!)}</span></>}</span>
          </li>
        ))}
      </ul>
    );
  };

  return (
    <AppShell>
      <div className="space-y-5">
        <div>
          <Link href="/raporlar" className="inline-flex items-center gap-1 text-sm text-ink-500 hover:text-brand-700"><ArrowLeft className="w-4 h-4" /> Raporlar</Link>
          <h1 className="page-title mt-1">Müşteri satış ve kârlılığı</h1>
        </div>
        <PeriodPicker {...period} onChange={setPeriod} />
        {error && <p role="alert" className="p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800">{error}</p>}
        {!data && !error && <p className="flex items-center gap-2 text-sm text-ink-500"><Loader2 className="w-4 h-4 animate-spin" /> Hesaplanıyor</p>}
        {data && (
          <>
            <dl className="grid grid-cols-2 lg:grid-cols-4 gap-3" data-testid="customer-totals">
              <div className="card p-4"><dt className="text-sm text-ink-500">Net satış</dt><dd className="mt-1 text-lg font-semibold tabular-nums" data-testid="total-net">{tl(data.total.net)}</dd></div>
              <div className="card p-4"><dt className="text-sm text-ink-500">Önceki döneme göre</dt><dd className="mt-1 text-lg font-semibold tabular-nums"><Change r={data.total} /></dd><dd className="text-xs text-ink-500">{prevText}: {tl(data.total.prevNet)}</dd></div>
              <div className="card p-4"><dt className="text-sm text-ink-500">Brüt kâr</dt><dd className="mt-1 text-lg font-semibold tabular-nums" data-testid="total-profit">{tl(data.total.profit)}</dd>
                {data.total.unknown > 0 && <dd className="text-xs text-ink-500">{tl(data.total.unknown)} satışın maliyeti bilinmiyor</dd>}</div>
              <div className="card p-4"><dt className="text-sm text-ink-500">Alan müşteri</dt><dd className="mt-1 text-lg font-semibold tabular-nums">{data.total.buyers}</dd><dd className="text-xs text-ink-500">Önceki dönem: {data.total.prevBuyers}</dd></div>
            </dl>
            {data.rateFallback && <p className="flex items-start gap-2 text-sm text-amber-800"><AlertTriangle className="w-4 h-4 mt-0.5 flex-shrink-0" /> Bazı günlerin kuru bulunamadı; firmanızın kayıtlı kuru kullanıldı.</p>}

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex flex-wrap gap-1.5" role="group" aria-label="Müşteri listesi">
                {TABS.map(t => (
                  <button key={t.key} type="button" onClick={() => { setTab(t.key); setOpen(''); }} aria-pressed={tab === t.key} data-testid={`customer-tab-${t.key}`}
                    className={`px-3 py-1.5 rounded-lg text-sm font-medium border ${tab === t.key ? 'bg-brand-700 text-white border-brand-700' : 'bg-white text-ink-600 border-ink-200 hover:bg-ink-50'}`}>{t.label} ({count(t.key)})</button>
                ))}
              </div>
              <label className="flex items-center gap-2 px-3 py-1.5 border border-ink-200 rounded-lg bg-white flex-1 min-w-[180px] sm:max-w-xs">
                <Search className="w-4 h-4 text-ink-400" /><input value={q} onChange={e => setQ(e.target.value)} placeholder="Müşteri ara" aria-label="Müşteri ara" className="w-full text-sm outline-none" data-testid="customer-search" />
              </label>
              <select value={sort} onChange={e => setSort(e.target.value as CustomerSort)} aria-label="Sıralama" className="input !w-auto py-1.5 text-sm" data-testid="customer-sort">
                {Object.entries(SORT_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
              </select>
              <button type="button" onClick={excel} disabled={!rows.length} className="btn-secondary !py-1.5 text-sm disabled:opacity-50" data-testid="customer-excel"><Download className="w-4 h-4" /> Excel</button>
            </div>

            {rows.length === 0 ? <p className="card p-6 text-sm text-ink-500" data-testid="customer-empty">{q.trim() ? 'Aramanıza uyan müşteri yok.' : EMPTY[tab]}</p> : (
              <>
                <div className="card overflow-x-auto hidden lg:block">
                  <table className="w-full text-sm" data-testid="customer-table">
                    <thead><tr className="text-left text-ink-500 border-b border-ink-200">
                      <th className="px-4 py-2.5 font-medium">Müşteri</th><th className="px-3 py-2.5 font-medium text-right">Net satış</th><th className="px-3 py-2.5 font-medium text-right">Önceki dönem</th>
                      <th className="px-3 py-2.5 font-medium text-right">Değişim</th><th className="px-3 py-2.5 font-medium text-right">Satış sayısı</th><th className="px-3 py-2.5 font-medium">Son alım</th><th className="px-3 py-2.5 font-medium text-right">Brüt kâr</th><th className="w-10" />
                    </tr></thead>
                    <tbody>
                      {rows.map(r => (
                        <Fragment key={r.id}>
                          <tr className="border-b border-ink-100 align-top" data-testid={`customer-row-${r.id}`}>
                            <td className="px-4 py-2.5">{name(r)}{unknownText(r) && <span className="block text-xs text-ink-500">{unknownText(r)}</span>}</td>
                            <td className="px-3 py-2.5 text-right tabular-nums whitespace-nowrap">{tl(r.net)}<span className="block text-xs text-ink-500">%{r.share.toLocaleString('tr-TR')} pay</span></td>
                            <td className="px-3 py-2.5 text-right tabular-nums whitespace-nowrap">{tl(r.prevNet)}</td>
                            <td className="px-3 py-2.5 text-right tabular-nums"><Change r={r} /></td>
                            <td className="px-3 py-2.5 text-right tabular-nums">{r.docs}</td>
                            <td className="px-3 py-2.5 tabular-nums">{r.lastSale ? day(r.lastSale) : '—'}</td>
                            <td className="px-3 py-2.5 text-right tabular-nums whitespace-nowrap font-medium">{profit(r)}</td>
                            <td className="pr-3 py-2">{toggle(r)}</td>
                          </tr>
                          {open === r.id && <tr className="border-b border-ink-100 bg-ink-50"><td colSpan={8} className="px-4 py-2">{detail(r)}</td></tr>}
                        </Fragment>
                      ))}
                    </tbody>
                  </table>
                </div>
                <ul className="space-y-2 lg:hidden" data-testid="customer-cards">
                  {rows.map(r => (
                    <li key={r.id} className="card p-4">
                      <div className="flex items-start justify-between gap-3"><div className="min-w-0 break-words">{name(r)}</div>{toggle(r)}</div>
                      <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1.5 text-sm">
                        <div><dt className="text-xs text-ink-500">Net satış</dt><dd className="tabular-nums">{tl(r.net)}</dd></div>
                        <div><dt className="text-xs text-ink-500">Brüt kâr</dt><dd className="tabular-nums">{profit(r)}</dd></div>
                        <div><dt className="text-xs text-ink-500">Önceki dönem</dt><dd className="tabular-nums">{tl(r.prevNet)} · <Change r={r} /></dd></div>
                        <div><dt className="text-xs text-ink-500">Son alım</dt><dd className="tabular-nums">{r.lastSale ? day(r.lastSale) : '—'} · {r.docs} satış</dd></div>
                      </dl>
                      {unknownText(r) && <p className="mt-1.5 text-xs text-ink-500">{unknownText(r)}</p>}
                      {open === r.id && <div className="mt-3 pt-2 border-t border-ink-100">{detail(r)}</div>}
                    </li>
                  ))}
                </ul>
              </>
            )}
            <ul className="text-xs text-ink-500 space-y-1">{notes.slice(1).map(n => <li key={n}>{n}</li>)}</ul>
          </>
        )}
      </div>
    </AppShell>
  );
}
