'use client';

// Bir depo: içindeki ürün ve hammaddeler, giren ve çıkanlar.
import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import AppShell from '@/app/components/app-shell';
import BackLink from '@/app/components/back-link';
import { PRIMARY_BTN } from '@/app/components/detail-header';
import MoreMenu from '@/app/components/more-menu';
import { ArrowRight, Loader2, Pencil, Search, Trash2 } from '@/app/components/icons';
import { formatQty } from '@/lib/order-units';
import DepotNameForm from '../name-form';

type Stock = { kind: 'product' | 'material'; id: string; name: string; code: string | null; unit: string; quantity: number };
type Move = { id: string; date: string; label: string; detail: string | null; href: string | null; itemName: string; itemHref: string | null; unit: string; quantity: number };
type View = { id: string; name: string; main: boolean; archived: boolean; stock: Stock[]; moves: Move[] };
const tr = (s: string) => s.toLocaleLowerCase('tr-TR');

export default function DepotPage() {
  const id = String(useParams()?.id ?? '');
  const router = useRouter();
  const [view, setView] = useState<View | null>(null);
  const [error, setError] = useState('');
  const [tab, setTab] = useState<'stok' | 'hareket'>('stok');
  const [renaming, setRenaming] = useState(false);
  const [q, setQ] = useState('');

  const load = useCallback(async () => {
    const r = await fetch(`/api/warehouses/${id}`).catch(() => null);
    const d = await r?.json().catch(() => null);
    if (r?.ok && d?.id) setView(d); else setError(d?.error || 'Depo yüklenemedi');
  }, [id]);
  useEffect(() => { load(); }, [load]);

  const rename = async (name: string) => {
    const r = await fetch(`/api/warehouses/${id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name }) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) return d.error || 'Ad değiştirilemedi';
    setRenaming(false);
    await load();
    return null;
  };
  const remove = async () => {
    if (!view || !window.confirm(`${view.name} silinsin mi?`)) return;
    setError('');
    const r = await fetch(`/api/warehouses/${id}`, { method: 'DELETE' }).catch(() => null);
    const d = await r?.json().catch(() => ({}));
    if (r?.ok) router.replace('/products/depolar'); else setError(d?.error || 'Depo silinemedi');
  };

  const stock = useMemo(() => (view?.stock ?? []).filter(s => !q.trim() || tr(`${s.name} ${s.code ?? ''}`).includes(tr(q.trim()))), [view, q]);
  const tabCls = (on: boolean) => `px-4 min-h-[40px] text-sm font-semibold rounded-lg ${on ? 'bg-brand-700 text-white' : 'text-ink-600 hover:bg-ink-50'}`;

  return (
    <AppShell>
      <div className="space-y-4 max-w-4xl">
        <BackLink href="/products/depolar" label="Depolar" />
        {error && <p role="alert" className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{error}</p>}
        {!view ? !error && <div className="flex justify-center py-12"><Loader2 className="w-7 h-7 animate-spin text-brand-700" /></div> : (
          <>
            <div className="flex items-center justify-between flex-wrap gap-3">
              <h1 className="page-title">{view.name}{view.archived && <span className="ml-2 align-middle px-2 py-0.5 rounded-full bg-ink-100 text-ink-600 text-xs font-sans">Kapatıldı</span>}</h1>
              <div className="flex gap-2">
                <Link href={`/products/depolar/tasi?nereden=${view.id}`} className={PRIMARY_BTN} data-testid="depot-move"><ArrowRight className="w-4 h-4" /> Başka depoya taşı</Link>
                {!view.main && !view.archived && <MoreMenu text="Diğer" testId="depot-more" items={[
                  { label: 'Adını değiştir', icon: Pencil, testId: 'depot-rename', onClick: () => setRenaming(true) },
                  { label: 'Depoyu sil', icon: Trash2, danger: true, testId: 'depot-delete', onClick: () => { void remove(); } },
                ]} />}
              </div>
            </div>
            {renaming && <DepotNameForm initial={view.name} saveLabel="Kaydet" onSave={rename} onCancel={() => setRenaming(false)} />}

            <div className="inline-flex gap-1 p-1 bg-white border border-ink-200 rounded-xl" role="tablist">
              <button type="button" role="tab" aria-selected={tab === 'stok'} onClick={() => setTab('stok')} className={tabCls(tab === 'stok')}>Depodakiler</button>
              <button type="button" role="tab" aria-selected={tab === 'hareket'} onClick={() => setTab('hareket')} className={tabCls(tab === 'hareket')} data-testid="depot-moves-tab">Giren ve çıkanlar</button>
            </div>

            {tab === 'stok' ? (
              <section className="bg-white rounded-xl shadow-card border border-ink-200/80 overflow-hidden" data-testid="depot-stock">
                {view.stock.length > 8 && (
                  <div className="relative p-3 border-b border-ink-100">
                    <Search className="w-4 h-4 text-ink-400 absolute left-6 top-6 pointer-events-none" />
                    <input value={q} onChange={e => setQ(e.target.value)} placeholder="Ürün adı ya da kodu" aria-label="Depoda ara" className="w-full pl-9 pr-3 min-h-[40px] border border-ink-200 rounded-lg text-sm outline-none focus:ring-2 focus:ring-brand-600" />
                  </div>
                )}
                {!stock.length ? <p className="text-center py-10 text-sm text-ink-500">{q ? 'Aramaya uyan ürün yok' : 'Bu depoda ürün yok'}</p> : (
                  <ul className="divide-y divide-ink-100">
                    {stock.slice(0, 500).map(s => (
                      <li key={`${s.kind}-${s.id}`} className="flex items-center gap-3 px-4 py-2.5 text-sm">
                        <Link href={`/${s.kind === 'product' ? 'products' : 'materials'}/${s.id}`} className="min-w-0 flex-1 text-ink-800 hover:underline break-words">
                          {s.name}{s.code && <span className="text-ink-500"> · {s.code}</span>}{s.kind === 'material' && <span className="ml-2 px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 text-xs">Hammadde</span>}
                        </Link>
                        <span className={`font-semibold tabular-nums whitespace-nowrap ${s.quantity < 0 ? 'text-red-600' : 'text-ink-800'}`}>{formatQty(s.quantity, s.unit)}</span>
                      </li>
                    ))}
                  </ul>
                )}
                {stock.length > 500 && <p className="px-4 py-2 text-xs text-ink-500 border-t border-ink-100">İlk 500 kayıt gösteriliyor; aramayla daraltın.</p>}
              </section>
            ) : (
              <section className="bg-white rounded-xl shadow-card border border-ink-200/80 overflow-hidden" data-testid="depot-moves">
                {!view.moves.length ? <p className="text-center py-10 text-sm text-ink-500">Bu depoda henüz hareket yok</p> : (
                  <ul className="divide-y divide-ink-100">
                    {view.moves.map(m => (
                      <li key={m.id} className="flex items-start gap-3 px-4 py-2.5 text-sm" data-testid="depot-move-row">
                        <span className="text-xs text-ink-500 whitespace-nowrap pt-0.5 w-20">{new Date(m.date).toLocaleDateString('tr-TR')}</span>
                        <div className="min-w-0 flex-1">
                          {m.itemHref ? <Link href={m.itemHref} className="font-medium text-ink-800 hover:underline break-words">{m.itemName}</Link> : <span className="font-medium text-ink-800">{m.itemName}</span>}
                          <p className="text-ink-500 break-words">{m.label}{m.detail && <> · {m.href ? <Link href={m.href} className="text-brand-700 hover:underline">{m.detail}</Link> : m.detail}</>}</p>
                        </div>
                        <span className={`font-semibold tabular-nums whitespace-nowrap ${m.quantity > 0 ? 'text-emerald-700' : 'text-red-600'}`}>{m.quantity > 0 ? '+' : ''}{formatQty(m.quantity, m.unit)}</span>
                      </li>
                    ))}
                  </ul>
                )}
                {view.moves.length >= 100 && <p className="px-4 py-2 text-xs text-ink-500 border-t border-ink-100">Son 100 hareket gösteriliyor.</p>}
              </section>
            )}
          </>
        )}
      </div>
    </AppShell>
  );
}
