'use client';

// Toplu fiyat değişikliği: ürün seç → kural → önizleme → uygula. Hesabı sunucu yapar (lib/bulk-price-data.ts);
// önizlemeden sonra fiyat değiştiyse hiçbir şey yazılmaz. Geçmişten geri alınabilir.
import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useSession } from 'next-auth/react';
import AppShell from '@/app/components/app-shell';
import Modal from '@/app/components/modal';
import { ArrowLeft, Check, ChevronDown, Loader2, RotateCcw, Search } from '@/app/components/icons';
import { ROUNDINGS, type PriceRow, type PriceRule } from '@/lib/bulk-price';
import { foldTr } from '@/lib/search';
import { formatDateTime } from '@/lib/time';

type Product = { id: string; name: string; code: string | null; unitPrice: number; currency: string; categoryId: string | null };
type Change = { id: string; summary: string; userName: string | null; createdAt: string; revertedAt: string | null; revertedByName: string | null; count: number };
type Item = { id: string; name: string; customerName: string | null; currency: string; oldPrice: number; newPrice: number; reverted: boolean };

const fmt = (n: number) => n.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 6 });
const input = 'px-3 py-2 border border-ink-200 rounded-lg text-sm outline-none focus:ring-2 focus:ring-brand-600 bg-white';
const key = (r: PriceRow) => `${r.kind}:${r.id}`;
const PAGE = 100;

async function call(url: string, body?: unknown) {
  const res = await fetch(url, body === undefined ? undefined : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(j.error || 'İşlem yapılamadı. Bağlantınızı kontrol edip yeniden deneyin.'), { status: res.status });
  return j;
}

export default function BulkPricePage() {
  const { data: session } = useSession() || {};
  const readOnly = (session?.user as any)?.role === 'VIEWER';
  const [products, setProducts] = useState<Product[] | null>(null);
  const [categories, setCategories] = useState<{ id: string; name: string }[]>([]);
  const [history, setHistory] = useState<Change[]>([]);
  const [error, setError] = useState('');
  const [done, setDone] = useState('');

  const [q, setQ] = useState('');
  const [category, setCategory] = useState('');
  const [currency, setCurrency] = useState('');
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [limit, setLimit] = useState(PAGE);

  const [mode, setMode] = useState<PriceRule['mode']>('percent');
  const [direction, setDirection] = useState<PriceRule['direction']>('up');
  const [value, setValue] = useState('');
  const [rounding, setRounding] = useState<number>(0.01);
  const [includeCustomer, setIncludeCustomer] = useState(false);

  const [rows, setRows] = useState<PriceRow[] | null>(null);
  const [off, setOff] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const [p, h] = await Promise.all([call('/api/products?list=1'), call('/api/price-changes')]);
      setProducts(p); setHistory(h);
    } catch (e: any) { setError(e.message); }
  }, []);
  useEffect(() => { void load(); fetch('/api/product-categories').then(r => r.json()).then(d => setCategories(Array.isArray(d) ? d : [])).catch(() => {}); }, [load]);

  const currencies = useMemo(() => Array.from(new Set((products ?? []).map(p => p.currency))), [products]);
  const shown = useMemo(() => {
    const n = foldTr(q.trim());
    return (products ?? []).filter(p => (!category || p.categoryId === category) && (!currency || p.currency === currency) && (!n || foldTr(`${p.name} ${p.code ?? ''}`).includes(n)));
  }, [products, q, category, currency]);
  useEffect(() => { setLimit(PAGE); }, [q, category, currency]);
  const allOn = shown.length > 0 && shown.every(p => picked.has(p.id));
  const toggleAll = () => setPicked(s => { const n = new Set(s); for (const p of shown) { if (allOn) n.delete(p.id); else n.add(p.id); } return n; });
  const toggle = (id: string) => setPicked(s => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  const request = { rule: { mode, direction, value, rounding }, productIds: Array.from(picked), includeCustomer };
  const preview = async () => {
    setBusy(true); setError(''); setDone('');
    try { setRows((await call('/api/price-changes/preview', request)).rows); setOff(new Set()); }
    catch (e: any) { setError(e.message); } finally { setBusy(false); }
  };
  const changing = (rows ?? []).filter(r => !r.skip), skipped = (rows ?? []).filter(r => r.skip);
  const chosen = changing.filter(r => !off.has(key(r)));
  const apply = async () => {
    setBusy(true); setError('');
    try {
      const r = await call('/api/price-changes', { ...request, rows: chosen.map(({ kind, id, old, new: n }) => ({ kind, id, old, new: n })) });
      setDone(`${r.count} fiyat değişti (${r.summary}). Vazgeçerseniz aşağıdan geri alabilirsiniz.`);
      setRows(null); setPicked(new Set()); setValue('');
      await load();
      window.scrollTo({ top: 0 });
    } catch (e: any) {
      setError(e.message);
      if (e.status === 409) { setRows(null); await load(); }
    } finally { setBusy(false); }
  };

  return (
    <AppShell>
      <div className="space-y-5 max-w-4xl">
        <div>
          <Link href="/products" className="inline-flex items-center gap-1.5 text-sm text-ink-500 hover:text-ink-700"><ArrowLeft className="w-4 h-4" /> Ürünler</Link>
          <h1 className="page-title mt-1">Toplu fiyat değişikliği</h1>
          <p className="text-sm text-ink-500">Kesilmiş satışlar, siparişler, proformalar ve tekrarlayan satışlar değişmez.</p>
        </div>

        {done && <p className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900" role="status" data-testid="price-done"><Check className="w-4 h-4 mt-0.5 shrink-0" />{done}</p>}
        {error && <p className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800" role="alert" data-testid="price-error">{error}</p>}

        {readOnly ? <p className="card p-4 text-sm text-ink-600">Görüntüleyici rolüyle fiyat değiştirilemez.</p> : rows ? (
          <section className="card overflow-hidden" data-testid="price-preview">
            <div className="p-4 border-b border-ink-100">
              <h2 className="font-semibold text-ink-900">Önizleme</h2>
              <p className="text-sm text-ink-500">Henüz hiçbir fiyat değişmedi. İstemediğiniz satırın işaretini kaldırın.</p>
            </div>
            <ul className="divide-y divide-ink-100 max-h-[55vh] overflow-y-auto">
              {changing.map(r => (
                <li key={key(r)}>
                  <label className="flex items-center gap-3 px-4 py-2.5 text-sm cursor-pointer hover:bg-ink-50" data-testid="price-row">
                    <input type="checkbox" checked={!off.has(key(r))} className="w-4 h-4 accent-brand-700 shrink-0"
                      onChange={() => setOff(s => { const n = new Set(s); if (n.has(key(r))) n.delete(key(r)); else n.add(key(r)); return n; })} />
                    <span className="flex-1 min-w-0">
                      <span className="block font-medium text-ink-900 truncate">{r.code ? `${r.code} · ` : ''}{r.name}</span>
                      {r.customerName && <span className="block text-xs text-ink-500 truncate">{r.customerName} için özel fiyat</span>}
                    </span>
                    <span className="text-right tabular-nums shrink-0"><span className="text-ink-500">{fmt(r.old)} →</span> <span className="font-semibold text-ink-900">{fmt(r.new)} {r.currency}</span></span>
                  </label>
                </li>
              ))}
              {!changing.length && <li className="px-4 py-4 text-sm text-ink-600">Bu seçimle değişecek fiyat yok.</li>}
            </ul>
            {skipped.length > 0 && (
              <details className="border-t border-ink-100 px-4 py-3 text-sm" data-testid="price-skipped">
                <summary className="cursor-pointer text-ink-600">{skipped.length} fiyat değişmeyecek</summary>
                <ul className="mt-2 space-y-1 text-ink-500 max-h-48 overflow-y-auto">{skipped.map(r => <li key={key(r)}>{r.name}{r.customerName ? ` (${r.customerName})` : ''}: {r.skip}</li>)}</ul>
              </details>
            )}
            <div className="flex flex-wrap justify-end gap-2 border-t border-ink-100 p-4">
              <button onClick={() => setRows(null)} disabled={busy} className="px-4 py-2 rounded-lg text-sm text-ink-600 hover:bg-ink-50">Geri dön</button>
              <button onClick={() => void apply()} disabled={busy || !chosen.length} data-testid="price-apply"
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium bg-brand-700 hover:bg-brand-800 text-white disabled:opacity-50">
                {busy && <Loader2 className="w-4 h-4 animate-spin" />} {chosen.length} fiyatı değiştir
              </button>
            </div>
          </section>
        ) : (
          <>
            <section className="card overflow-hidden">
              <div className="p-4 space-y-3 border-b border-ink-100">
                <h2 className="font-semibold text-ink-900">1. Ürünleri seçin</h2>
                <div className="flex flex-wrap gap-2">
                  <div className="relative flex-1 min-w-[12rem]">
                    <Search className="w-4 h-4 text-ink-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input value={q} onChange={e => setQ(e.target.value)} placeholder="Ürün ara" aria-label="Ürün ara" className={`${input} w-full pl-9`} data-testid="price-search" />
                  </div>
                  {categories.length > 0 && (
                    <select value={category} onChange={e => setCategory(e.target.value)} aria-label="Kategori" className={input} data-testid="price-category">
                      <option value="">Tüm kategoriler</option>{categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                    </select>
                  )}
                  {currencies.length > 1 && (
                    <select value={currency} onChange={e => setCurrency(e.target.value)} aria-label="Para birimi" className={input} data-testid="price-currency">
                      <option value="">Tüm para birimleri</option>{currencies.map(c => <option key={c}>{c}</option>)}
                    </select>
                  )}
                </div>
                <div className="flex items-center justify-between gap-3 text-sm">
                  <label className="flex items-center gap-2 cursor-pointer text-ink-700">
                    <input type="checkbox" checked={allOn} onChange={toggleAll} disabled={!shown.length} className="w-4 h-4 accent-brand-700" data-testid="price-all" /> Listedekilerin hepsi ({shown.length})
                  </label>
                  <span className="text-ink-500" data-testid="price-count">{picked.size} ürün seçili{picked.size > 0 && <button onClick={() => setPicked(new Set())} className="ml-2 text-brand-700 hover:underline">Temizle</button>}</span>
                </div>
              </div>
              <ul className="divide-y divide-ink-100 max-h-80 overflow-y-auto" data-testid="price-products">
                {!products && !error && <li className="p-4 text-sm text-ink-500 flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" /> Yükleniyor…</li>}
                {products && !shown.length && <li className="p-4 text-sm text-ink-500">Ürün bulunamadı.</li>}
                {shown.slice(0, limit).map(p => (
                  <li key={p.id}>
                    <label className="flex items-center gap-3 px-4 py-2.5 text-sm cursor-pointer hover:bg-ink-50">
                      <input type="checkbox" checked={picked.has(p.id)} onChange={() => toggle(p.id)} className="w-4 h-4 accent-brand-700 shrink-0" />
                      <span className="flex-1 min-w-0 truncate">{p.code ? <span className="text-ink-500">{p.code} · </span> : null}{p.name}</span>
                      <span className="tabular-nums text-ink-700 shrink-0">{fmt(p.unitPrice)} {p.currency}</span>
                    </label>
                  </li>
                ))}
                {shown.length > limit && <li><button onClick={() => setLimit(l => l + PAGE * 5)} className="w-full py-3 text-sm font-medium text-brand-700">Daha fazla göster ({limit} / {shown.length})</button></li>}
              </ul>
            </section>

            <section className="card p-4 space-y-4">
              <h2 className="font-semibold text-ink-900">2. Değişikliği girin</h2>
              <div className="flex flex-wrap items-end gap-3">
                <Choice label="İşlem" value={direction} onChange={setDirection} options={[['up', 'Artır'], ['down', 'İndir']]} testId="price-direction" />
                <Choice label="Tür" value={mode} onChange={setMode} options={[['percent', 'Yüzde'], ['amount', 'Tutar']]} testId="price-mode" />
                <label className="text-sm"><span className="block mb-1 font-medium text-ink-700">{mode === 'percent' ? 'Yüzde' : 'Tutar'}</span>
                  <input value={value} onChange={e => setValue(e.target.value)} inputMode="decimal" placeholder={mode === 'percent' ? 'ör. 10' : 'ör. 5,00'} className={`${input} w-32`} data-testid="price-value" /></label>
                <label className="text-sm"><span className="block mb-1 font-medium text-ink-700">Yuvarlama</span>
                  <select value={rounding} onChange={e => setRounding(Number(e.target.value))} className={input} data-testid="price-rounding">
                    {ROUNDINGS.map(r => <option key={r} value={r}>{r === 0.01 ? 'Kuruş (0,01)' : r === 1 ? 'Tam sayı (1)' : r.toLocaleString('tr-TR', { minimumFractionDigits: 2 })}</option>)}
                  </select></label>
              </div>
              <label className="flex items-start gap-2 text-sm text-ink-700 cursor-pointer">
                <input type="checkbox" checked={includeCustomer} onChange={e => setIncludeCustomer(e.target.checked)} className="w-4 h-4 mt-0.5 accent-brand-700" data-testid="price-customer" />
                <span>Müşteriye özel fiyatları da değiştir<span className="block text-xs text-ink-500">Kapalıyken özel fiyat verdiğiniz müşteriler eski fiyatla devam eder.</span></span>
              </label>
              <div className="flex justify-end">
                <button onClick={() => void preview()} disabled={busy || !picked.size || !value.trim()} data-testid="price-preview-btn"
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium bg-brand-700 hover:bg-brand-800 text-white disabled:opacity-50">
                  {busy && <Loader2 className="w-4 h-4 animate-spin" />} Önizle
                </button>
              </div>
            </section>
          </>
        )}

        {history.length > 0 && <History list={history} readOnly={readOnly} onReverted={(text) => { setDone(text); setError(''); void load(); window.scrollTo({ top: 0 }); }} />}
      </div>
    </AppShell>
  );
}

function Choice<V extends string>({ label, value, onChange, options, testId }: { label: string; value: V; onChange: (v: V) => void; options: Array<[V, string]>; testId: string }) {
  return (
    <div className="text-sm" role="radiogroup" aria-label={label}>
      <span className="block mb-1 font-medium text-ink-700">{label}</span>
      <div className="inline-flex rounded-lg border border-ink-200 overflow-hidden bg-white">
        {options.map(([v, text]) => (
          <button key={v} type="button" role="radio" aria-checked={value === v} onClick={() => onChange(v)} data-testid={`${testId}-${v}`}
            className={`px-3 py-2 font-medium ${value === v ? 'bg-brand-700 text-white' : 'text-ink-600 hover:bg-ink-50'}`}>{text}</button>
        ))}
      </div>
    </div>
  );
}

function History({ list, readOnly, onReverted }: { list: Change[]; readOnly: boolean; onReverted: (text: string) => void }) {
  const [open, setOpen] = useState<string | null>(null);
  const [items, setItems] = useState<Record<string, Item[]>>({});
  const [ask, setAsk] = useState<Change | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const show = async (id: string) => {
    if (open === id) return setOpen(null);
    setOpen(id);
    if (!items[id]) try { const c = await call(`/api/price-changes/${id}`); setItems(m => ({ ...m, [id]: c.items })); } catch (e: any) { setError(e.message); }
  };
  const revert = async () => {
    if (!ask) return;
    setBusy(true); setError('');
    try {
      const r = await call(`/api/price-changes/${ask.id}/revert`, {});
      setItems(({ [ask.id]: _old, ...rest }) => rest); setOpen(null); setAsk(null);
      onReverted(`${r.reverted} fiyat eski haline döndü.${r.kept.length ? ` Sonradan değiştiği için dokunulmayanlar: ${r.kept.slice(0, 10).join(', ')}${r.kept.length > 10 ? ` ve ${r.kept.length - 10} fiyat daha` : ''}.` : ''}`);
    } catch (e: any) { setError(e.message); setAsk(null); } finally { setBusy(false); }
  };
  return (
    <section className="space-y-2" data-testid="price-history">
      <h2 className="section-title">Geçmiş</h2>
      {error && <p className="text-sm text-red-700" role="alert">{error}</p>}
      <ul className="card divide-y divide-ink-100 overflow-hidden">
        {list.map(c => (
          <li key={c.id} data-testid="price-change">
            <div className="flex items-center gap-3 px-4 py-3">
              <button onClick={() => void show(c.id)} aria-expanded={open === c.id} className="flex items-center gap-3 flex-1 min-w-0 text-left">
                <ChevronDown className={`w-4 h-4 text-ink-400 shrink-0 transition-transform ${open === c.id ? '' : '-rotate-90'}`} />
                <span className="min-w-0"><span className="block text-sm font-medium text-ink-900">{c.summary} · {c.count} fiyat</span>
                  <span className="block text-xs text-ink-500">{formatDateTime(c.createdAt)}{c.userName ? ` · ${c.userName}` : ''}</span></span>
              </button>
              {c.revertedAt ? <span className="text-xs text-ink-500 text-right">Geri alındı<br />{formatDateTime(c.revertedAt)}</span> : !readOnly && (
                <button onClick={() => setAsk(c)} data-testid="price-revert" className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-ink-200 text-sm text-ink-700 hover:bg-ink-50 whitespace-nowrap"><RotateCcw className="w-4 h-4" /> Geri al</button>
              )}
            </div>
            {open === c.id && (
              <ul className="bg-ink-50 px-4 py-2 text-sm max-h-72 overflow-y-auto divide-y divide-ink-200/70">
                {!items[c.id] ? <li className="py-2 text-ink-500">Yükleniyor…</li> : items[c.id].map(i => (
                  <li key={i.id} className="flex gap-3 py-1.5"><span className="flex-1 min-w-0">{i.name}{i.customerName ? <span className="text-ink-500"> ({i.customerName})</span> : null}{c.revertedAt && !i.reverted ? <span className="text-xs text-amber-800"> · geri alınmadı</span> : null}</span>
                    <span className="tabular-nums shrink-0">{fmt(i.oldPrice)} → {fmt(i.newPrice)} {i.currency}</span></li>
                ))}
              </ul>
            )}
          </li>
        ))}
      </ul>
      <Modal isOpen={!!ask} onClose={() => setAsk(null)} title="Fiyatlar geri alınsın mı?">
        <div className="space-y-4">
          <p className="text-sm text-ink-600">{ask?.summary} · {ask?.count} fiyat. Bu değişiklikten sonra elle değiştirdiğiniz fiyatlara dokunulmaz.</p>
          <div className="flex justify-end gap-2">
            <button onClick={() => setAsk(null)} className="px-4 py-2 rounded-lg text-sm text-ink-600 hover:bg-ink-50">Vazgeç</button>
            <button onClick={() => void revert()} disabled={busy} data-testid="price-revert-ok" className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium bg-brand-700 hover:bg-brand-800 text-white disabled:opacity-50">{busy && <Loader2 className="w-4 h-4 animate-spin" />} Geri al</button>
          </div>
        </div>
      </Modal>
    </section>
  );
}
