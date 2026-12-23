'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import AppShell from '@/app/components/app-shell';
import DocTabs from '@/app/invoices/doc-tabs';
import { Pager } from '@/app/components/pager';
import { Loader2, Plus, Search } from '@/app/components/icons';
import { formatDate } from '@/lib/time';
import ProformaBadge from './state-badge';

const money = (n: number) => n.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export default function ProformasPage() {
  const router = useRouter();
  const customerId = useSearchParams()?.get('customerId') ?? '';
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<{ items: any[]; total: number; totalPages: number } | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => { const h = setTimeout(() => { setQuery(search.trim()); setPage(1); }, 300); return () => clearTimeout(h); }, [search]);
  useEffect(() => {
    let live = true;
    const q = new URLSearchParams({ page: String(page), limit: '50', ...(query ? { q: query } : {}), ...(customerId ? { customerId } : {}) });
    setError(false);
    fetch(`/api/proformas?${q}`).then(r => { if (!r.ok) throw new Error(); return r.json(); }).then(d => { if (live) setData(d); }).catch(() => { if (live) setError(true); });
    return () => { live = false; };
  }, [page, query, customerId]);

  const newHref = `/invoices/new?proforma=1${customerId ? `&customerId=${customerId}` : ''}`;
  const items = data?.items ?? [];
  return (
    <AppShell>
      <div className="space-y-4">
        <div className="flex items-center justify-between flex-wrap gap-3">
          <div>
            <h1 className="page-title">Proformalar</h1>
            <p className="text-ink-500 text-sm">{(data?.total ?? 0).toLocaleString('tr-TR')} proforma · bakiyeye ve stoğa yansımaz</p>
          </div>
          <div className="flex items-center gap-3 flex-wrap">
            <div className="flex items-center gap-2 border border-ink-200 rounded-lg bg-white px-3 py-1.5 shadow-sm">
              <Search className="w-4 h-4 text-ink-400 flex-shrink-0" />
              <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Müşteri veya belge no..." aria-label="Proforma ara" className="text-sm outline-none w-44 placeholder:text-ink-300" />
            </div>
            <Link href={newHref} className="flex items-center gap-2 px-4 py-2 bg-brand-700 hover:bg-brand-800 text-white rounded-lg font-medium shadow-sm text-sm" data-testid="new-proforma">
              <Plus className="w-4 h-4" /> Yeni Proforma
            </Link>
          </div>
        </div>
        <DocTabs active="proforma" customerId={customerId} />
        {customerId && (
          <div className="flex flex-wrap items-center gap-3 bg-brand-50 border border-brand-200 rounded-xl px-4 py-2.5 text-sm text-brand-900">
            <Link href={`/customers/${customerId}`} className="px-3 py-1 bg-white border border-brand-200 hover:bg-brand-100 text-brand-800 rounded-lg text-xs font-medium">← Müşteri sayfasına dön</Link>
            {items[0]?.customer?.name}
            <Link href="/invoices/proforma" className="ml-auto text-xs font-medium hover:underline">Tüm proformalar</Link>
          </div>
        )}
        {error ? <p role="alert" className="text-center py-16 text-red-600 text-sm">Proformalar yüklenemedi. Sayfayı yenileyin.</p>
          : !data ? <div className="flex justify-center py-12"><Loader2 className="w-8 h-8 animate-spin text-brand-700" /></div>
          : !items.length ? (
            <div className="text-center py-16 bg-white rounded-xl shadow-card border border-ink-200/80 text-sm text-ink-500">
              {query ? 'Aramanıza uyan proforma yok.' : 'Henüz proforma yok. Müşterinize fiyat ve koşulları gösteren bir belge hazırlayın; onaylanınca tek dokunuşla satışa çevirin.'}
            </div>
          ) : (<>
            <ul className="sm:hidden space-y-2">
              {items.map(p => (
                <li key={p.id}>
                  <Link href={`/invoices/proforma/${p.id}`} className="flex items-start justify-between gap-3 bg-white rounded-xl border border-ink-200 shadow-card px-4 py-3">
                    <span className="min-w-0"><span className="block font-medium text-ink-800 truncate">{p.customer?.name}</span><span className="block text-xs text-ink-500 mt-0.5 mb-1">{p.no} · {formatDate(p.date)}</span><ProformaBadge p={p} /></span>
                    <span className="font-semibold tabular-nums whitespace-nowrap">{money(p.total)} <span className="text-xs font-normal text-ink-400">{p.currency}</span></span>
                  </Link>
                </li>
              ))}
            </ul>
            <div className="hidden sm:block bg-white rounded-xl shadow-card overflow-x-auto border border-ink-200">
              <table className="w-full text-sm">
                <thead><tr className="bg-ink-50 text-ink-500 text-[11px] font-semibold uppercase tracking-[0.08em] border-b border-ink-200 text-left">
                  <th className="px-4 py-3">Belge No</th><th className="px-4 py-3">Müşteri</th><th className="px-4 py-3">Tarih</th><th className="px-4 py-3">Geçerlilik</th><th className="px-4 py-3">Durum</th><th className="px-4 py-3 text-right">Tutar</th>
                </tr></thead>
                <tbody>
                  {items.map(p => (
                    <tr key={p.id} onClick={() => router.push(`/invoices/proforma/${p.id}`)} className="border-b border-ink-100 last:border-0 hover:bg-ink-50/60 cursor-pointer">
                      <td className="px-4 py-3 whitespace-nowrap"><Link href={`/invoices/proforma/${p.id}`} onClick={e => e.stopPropagation()} className="font-medium text-brand-800 hover:underline">{p.no}</Link></td>
                      <td className="px-4 py-3 font-medium text-ink-800">{p.customer?.name}</td>
                      <td className="px-4 py-3 text-ink-600">{formatDate(p.date)}</td>
                      <td className="px-4 py-3 text-ink-600">{p.validUntil ? formatDate(p.validUntil) : '—'}</td>
                      <td className="px-4 py-3"><ProformaBadge p={p} /></td>
                      <td className="px-4 py-3 text-right font-semibold tabular-nums whitespace-nowrap">{money(p.total)} <span className="text-xs font-normal text-ink-400">{p.currency}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pager page={page} totalPages={data.totalPages} total={data.total} onChange={setPage} />
          </>)}
      </div>
    </AppShell>
  );
}
