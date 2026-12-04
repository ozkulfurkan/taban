'use client';

// Numune listesi: kim bekliyor, kime ne gitti. Durum sekmeleri, müşteri / ürün / tarih filtreleri, sayaçlar.
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSession } from 'next-auth/react';
import AppShell from '@/app/components/app-shell';
import { Pager } from '@/app/components/pager';
import SearchPicker from '@/app/components/search-picker';
import { AlertTriangle, BarChart2, Loader2, Package, Plus, X } from '@/app/components/icons';
import { formatDate } from '@/lib/time';
import { StatusBadge, daysSince, qtyText, sizesText, usePickLists } from './shared';

const TABS = [
  { key: 'bekleyen', label: 'Bekleyen' },
  { key: 'musteride', label: 'Müşteride' },
  { key: 'sonuclanan', label: 'Sonuçlanan' },
  { key: 'iade-gecikti', label: 'İadesi geciken' },
  { key: '', label: 'Tümü' },
];

type Counts = { waiting: number; atCustomer: number; overdue: number; orderedThisMonth: number };

export default function SamplesPage() {
  const { data: session } = useSession();
  const canWrite = (session?.user as any)?.role !== 'VIEWER';
  const { customers, productOpts } = usePickLists();
  const [ready, setReady] = useState(false);
  const [f, setF] = useState({ status: 'bekleyen', customerId: '', productId: '', from: '', to: '', q: '' });
  const [page, setPage] = useState(1);
  const [data, setData] = useState<{ items: any[]; total: number; limit: number; counts: Counts | null } | null>(null);
  const [loading, setLoading] = useState(true);

  // Cari ve ürün detayından gelen bağlantılar: /samples?customerId=… / ?productId=…
  useEffect(() => {
    const sp = new URLSearchParams(window.location.search);
    const customerId = sp.get('customerId') ?? '';
    const productId = sp.get('productId') ?? '';
    setF(x => ({ ...x, customerId, productId, status: sp.get('status') ?? (customerId || productId ? '' : x.status) }));
    setReady(true);
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    const qs = new URLSearchParams({ page: String(page), limit: '50' });
    qs.set('status', f.status || 'all');
    for (const k of ['customerId', 'productId', 'from', 'to', 'q'] as const) if (f[k]) qs.set(k, f[k]);
    try {
      const r = await fetch(`/api/samples?${qs}`);
      setData(r.ok ? await r.json() : { items: [], total: 0, limit: 50, counts: null });
    } finally { setLoading(false); }
  }, [f, page]);

  useEffect(() => { if (ready) load(); }, [ready, load]);

  const set = (p: Partial<typeof f>) => { setF(x => ({ ...x, ...p })); setPage(1); };
  const c = data?.counts;
  const cards: Array<{ key: string; label: string; value: number | undefined; tone: string }> = [
    { key: 'bekleyen', label: 'Bekleyen', value: c?.waiting, tone: 'text-amber-700' },
    { key: 'musteride', label: 'Müşteride', value: c?.atCustomer, tone: 'text-brand-700' },
    { key: 'iade-gecikti', label: 'İadesi geciken', value: c?.overdue, tone: 'text-red-700' },
    { key: 'sonuclanan', label: 'Bu ay siparişe dönen', value: c?.orderedThisMonth, tone: 'text-emerald-700' },
  ];
  const filtered = !!(f.customerId || f.productId || f.from || f.to || f.q);

  return (
    <AppShell>
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-2">
            <Package className="w-5 h-5 text-ink-600" />
            <h1 className="page-title">Numuneler</h1>
          </div>
          <div className="flex items-center gap-2">
            <Link href="/raporlar/numune" className="btn-secondary" data-testid="samples-report-link"><BarChart2 className="w-4 h-4" /> Rapor</Link>
            {canWrite && <Link href="/samples/new" className="btn-primary" data-testid="samples-new"><Plus className="w-4 h-4" /> Yeni numune</Link>}
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {cards.map(k => (
            <button key={k.key} type="button" onClick={() => set({ status: k.key })} data-testid={`samples-count-${k.key}`}
              className={`card px-4 py-3 text-left hover:shadow transition ${f.status === k.key ? 'ring-2 ring-brand-600/40' : ''}`}>
              <p className="text-xs text-ink-500">{k.label}</p>
              <p className={`text-2xl font-semibold ${k.tone}`}>{k.value ?? '—'}</p>
            </button>
          ))}
        </div>

        <div className="flex gap-1 flex-wrap border-b border-ink-200">
          {TABS.map(t => (
            <button key={t.key || 'all'} type="button" onClick={() => set({ status: t.key })} data-testid={`samples-tab-${t.key || 'all'}`}
              className={`px-3 py-2 text-sm font-medium border-b-2 -mb-px ${f.status === t.key ? 'border-brand-700 text-brand-800' : 'border-transparent text-ink-500 hover:text-ink-800'}`}>
              {t.label}
            </button>
          ))}
        </div>

        <div className="card p-3 grid gap-3 md:grid-cols-2 xl:grid-cols-5 items-start">
          <SearchPicker items={customers} value={f.customerId} onChange={id => set({ customerId: id })} placeholder="Müşteri ara" tid="samples-f-customer" empty="Müşteri bulunamadı" />
          <SearchPicker items={productOpts} value={f.productId} onChange={id => set({ productId: id })} placeholder="Ürün ara" tid="samples-f-product" empty="Ürün bulunamadı" />
          <label className="text-xs text-ink-500">Talep tarihi (başlangıç)
            <input type="date" className="input mt-1" value={f.from} onChange={e => set({ from: e.target.value })} data-testid="samples-f-from" />
          </label>
          <label className="text-xs text-ink-500">Bitiş
            <input type="date" className="input mt-1" value={f.to} onChange={e => set({ to: e.target.value })} data-testid="samples-f-to" />
          </label>
          <div className="flex gap-2">
            <input className="input" placeholder="No, aday, açıklama" value={f.q} onChange={e => set({ q: e.target.value })} data-testid="samples-f-q" />
            {filtered && (
              <button type="button" className="btn-ghost" title="Filtreleri temizle" data-testid="samples-f-clear"
                onClick={() => set({ customerId: '', productId: '', from: '', to: '', q: '' })}><X className="w-4 h-4" /></button>
            )}
          </div>
        </div>

        <div className="card overflow-x-auto">
          {loading && !data ? (
            <div className="p-10 flex justify-center"><Loader2 className="w-6 h-6 animate-spin text-ink-400" /></div>
          ) : !data?.items.length ? (
            <div className="p-10 text-center text-ink-500" data-testid="samples-empty">
              {filtered || f.status ? 'Bu filtrelere uyan numune yok.' : 'Henüz numune kaydı yok.'}
            </div>
          ) : (
            <table className="table-base" data-testid="samples-table">
              <thead>
                <tr><th>No</th><th>Alıcı</th><th>Ürünler</th><th className="text-right">Miktar</th><th>Talep</th><th>Gönderim</th><th>Durum</th><th className="text-right">Gün</th></tr>
              </thead>
              <tbody>
                {data.items.map(s => {
                  const days = s.sentAt ? daysSince(s.sentAt) : daysSince(s.requestedAt);
                  return (
                    <tr key={s.id} data-testid="sample-row" className="cursor-pointer" onClick={() => { window.location.href = `/samples/${s.id}`; }}>
                      <td className="font-medium whitespace-nowrap"><Link href={`/samples/${s.id}`} className="text-brand-700 hover:underline" onClick={e => e.stopPropagation()}>{s.no}</Link></td>
                      <td>
                        <span className="font-medium text-ink-900">{s.recipient}</span>
                        {!s.customer && <span className="badge-warning ml-2" data-testid="sample-prospect">Aday</span>}
                      </td>
                      <td className="max-w-[22rem]">
                        {s.items.map((i: any, n: number) => (
                          <div key={n} className="truncate text-ink-700">
                            {i.description}{i.color ? ` · ${i.color}` : ''}
                            {i.sizes && <span className="text-ink-400 text-xs ml-1">({sizesText(i.sizes)})</span>}
                          </div>
                        ))}
                      </td>
                      <td className="text-right whitespace-nowrap" data-testid="sample-qty">{qtyText(s.quantity, s.unit)}</td>
                      <td className="whitespace-nowrap">{formatDate(s.requestedAt)}</td>
                      <td className="whitespace-nowrap">{s.sentAt ? formatDate(s.sentAt) : '—'}</td>
                      <td>
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <StatusBadge status={s.status} />
                          {s.overdue && <span className="badge-danger" title="İade tarihi geçti"><AlertTriangle className="w-3 h-3" /> İade gecikti</span>}
                          {s.charged && <span className="badge-neutral">Ücretli</span>}
                        </div>
                      </td>
                      <td className="text-right text-ink-500">{['ORDERED', 'CANCELLED', 'APPROVED', 'REJECTED'].includes(s.status) ? '' : days}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
        {data && <Pager page={page} total={data.total} totalPages={Math.ceil(data.total / data.limit)} onChange={setPage} />}
      </div>
    </AppShell>
  );
}
