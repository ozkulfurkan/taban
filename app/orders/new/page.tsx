'use client';

// G-27 PR-2: yeni sipariş, tabancının telefonla aldığı siparişi hızlı girmesi için.
// Sıra: müşteri → (son siparişi kopyala) → ürün → renk → numaralar → termin → not. Kaydet hep altta.
import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import AppShell from '@/app/components/app-shell';
import StickySaveBar from '@/app/components/sticky-save-bar';
import BackLink from '@/app/components/back-link';
import { AlertTriangle, Plus, Trash2, X, Check, Search, Package } from '@/app/components/icons';
import { formatQty, isPairUnit, orderUnit, unitDecimals } from '@/lib/order-units';
import { fmtKg, partNeedKg } from '@/lib/material-needs';
import {
  type EntryLine, type EntryProduct, buildOrderBody, bump, fillRange, lineTotal, linesFromOrder, newLine,
  orderBrief, productColors, productSizes,
} from '@/lib/order-entry';

const DRAFT_KEY = 'order-draft-v1';
type Draft = { customerId: string; lines: EntryLine[]; termin: string; notes: string; at: number };

const trLower = (s: string) => s.toLocaleLowerCase('tr');
const inputCls = 'w-full px-3 py-2.5 border border-ink-200 rounded-lg text-base focus:ring-2 focus:ring-brand-600 outline-none bg-white';

/** Aranabilir seçim: yazdıkça süzülür, seçilince kart olarak görünür */
function Picker({ items, value, onChange, placeholder, tid, empty }: {
  items: { id: string; label: string; sub?: string }[]; value: string; onChange: (id: string) => void;
  placeholder: string; tid: string; empty: string;
}) {
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const chosen = items.find(i => i.id === value);
  const list = useMemo(() => {
    const t = trLower(q.trim());
    return (t ? items.filter(i => trLower(`${i.label} ${i.sub ?? ''}`).includes(t)) : items).slice(0, 8);
  }, [items, q]);
  if (chosen) {
    return (
      <div className="flex items-center gap-3 rounded-xl border-2 border-brand-600 bg-brand-50 px-3 py-2.5" data-testid={`${tid}-chosen`}>
        <Check className="w-5 h-5 text-brand-700 flex-shrink-0" />
        <div className="min-w-0 flex-1">
          <p className="font-semibold text-ink-900 truncate">{chosen.label}</p>
          {chosen.sub && <p className="text-xs text-ink-500 truncate">{chosen.sub}</p>}
        </div>
        <button type="button" onClick={() => { onChange(''); setQ(''); setOpen(true); }} data-testid={`${tid}-change`}
          className="px-3 py-1.5 rounded-lg border border-ink-200 bg-white text-sm font-medium text-ink-700 hover:bg-ink-50">Değiştir</button>
      </div>
    );
  }
  return (
    <div className="relative">
      <Search className="w-4 h-4 text-ink-400 absolute left-3 top-3.5 pointer-events-none" />
      <input value={q} onChange={e => { setQ(e.target.value); setOpen(true); }} onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); if (list[0]) onChange(list[0].id); } }}
        placeholder={placeholder} data-testid={`${tid}-search`} role="combobox" aria-expanded={open} aria-controls={`${tid}-list`} autoComplete="off"
        className={`${inputCls} pl-9`} />
      {open && (
        <ul id={`${tid}-list`} className="absolute z-30 mt-1 w-full max-h-72 overflow-auto rounded-xl border border-ink-200 bg-white shadow-lg" role="listbox">
          {list.length === 0 && <li className="px-3 py-3 text-sm text-ink-500">{empty}</li>}
          {list.map(i => (
            <li key={i.id} role="option" aria-selected={false}>
              <button type="button" onMouseDown={e => e.preventDefault()} onClick={() => { onChange(i.id); setOpen(false); }} data-testid={`${tid}-opt`}
                className="w-full text-left px-3 py-2.5 hover:bg-brand-50 border-b border-ink-100 last:border-0">
                <span className="font-medium text-ink-800">{i.label}</span>
                {i.sub && <span className="block text-xs text-ink-500">{i.sub}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default function NewOrderPage() {
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [customers, setCustomers] = useState<any[]>([]);
  const [products, setProducts] = useState<any[]>([]);
  const [materials, setMaterials] = useState<any[]>([]);
  const [loaded, setLoaded] = useState(false);

  const [customerId, setCustomerId] = useState('');
  const [lines, setLines] = useState<EntryLine[]>([newLine()]);
  const [termin, setTermin] = useState('');
  const [notes, setNotes] = useState('');
  const [partMaterials, setPartMaterials] = useState<Record<string, string>>({});
  const [lastOrder, setLastOrder] = useState<any>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [fill, setFill] = useState<Record<string, { from: string; to: string; n: string }>>({});
  const draftReady = useRef(false);

  useEffect(() => {
    Promise.all([
      fetch('/api/customers?minimal=true').then(r => r.json()).then(d => setCustomers(Array.isArray(d) ? d : (d.customers ?? []))).catch(() => {}),
      fetch('/api/products').then(r => r.json()).then(d => setProducts(Array.isArray(d) ? d : [])).catch(() => {}),
      fetch('/api/materials').then(r => r.json()).then(d => setMaterials(Array.isArray(d) ? d : [])).catch(() => {}),
    ]).finally(() => setLoaded(true));
    // A-7: yarım kalan sipariş
    try {
      const d = JSON.parse(localStorage.getItem(DRAFT_KEY) || 'null') as Draft | null;
      if (d && (d.customerId || d.lines?.some(l => l.productId))) setDraft(d);
      else draftReady.current = true;
    } catch { draftReady.current = true; }
  }, []);

  // Her değişiklikte taslak saklanır (soru cevaplanana kadar eski taslak ezilmez)
  useEffect(() => {
    if (!draftReady.current) return;
    try {
      if (customerId || lines.some(l => l.productId)) localStorage.setItem(DRAFT_KEY, JSON.stringify({ customerId, lines, termin, notes, at: Date.now() }));
      else localStorage.removeItem(DRAFT_KEY);
    } catch { /* tarayıcı saklamaya izin vermiyor */ }
  }, [customerId, lines, termin, notes]);

  // A-3: müşterinin son siparişi
  useEffect(() => {
    setLastOrder(null);
    if (!customerId) return;
    let off = false;
    fetch(`/api/orders?customerId=${encodeURIComponent(customerId)}&limit=1`).then(r => r.json()).then(d => {
      const o = Array.isArray(d) ? d[0] : null;
      // Müşteri adı gizli profilde süzgeç yok sayılır; başka müşterinin siparişi önerilmez
      if (!off && o && o.customerId === customerId && linesFromOrder(o).length) setLastOrder(o);
    }).catch(() => {});
    return () => { off = true; };
  }, [customerId]);

  const prodOf = (id: string): EntryProduct | undefined => products.find((p: any) => p.id === id);
  const single = lines.length === 1 ? prodOf(lines[0].productId) : undefined;
  const parts: any[] = (single && isPairUnit(single.unit) ? (single as any).parts : null) ?? [];

  // Tek kalemde hammadde varsayılanları ürünün reçetesinden
  const singleId = lines.length === 1 ? lines[0].productId : '';
  useEffect(() => {
    const p: any = products.find((x: any) => x.id === singleId);
    const d: Record<string, string> = {};
    for (const part of p?.parts ?? []) if (part.materialId) d[part.id] = part.materialId;
    setPartMaterials(d);
  }, [singleId, products]);

  const setLine = (key: string, patch: Partial<EntryLine>) => setLines(ls => ls.map(l => (l.key === key ? { ...l, ...patch } : l)));

  const totals = useMemo(() => {
    const by: Record<string, number> = {};
    for (const l of lines) {
      if (!l.productId) continue;
      const p = prodOf(l.productId);
      const u = orderUnit(p?.unit);
      by[u] = Math.round(((by[u] ?? 0) + lineTotal(l, p)) * 1000) / 1000;
    }
    return by;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lines, products]);
  const totalText = Object.entries(totals).filter(([, q]) => q > 0).map(([u, q]) => formatQty(q, u)).join(' + ') || '0 çift';
  const singleTotal = single ? lineTotal(lines[0], single) : 0;

  // G-27 A-6: kaydet pasifken neyin eksik olduğu yazılır
  const anyProduct = lines.some(l => l.productId);
  const emptyLine = lines.find(l => l.productId && !lineTotal(l, prodOf(l.productId)));
  const missing = [
    !customerId && 'müşteri',
    !anyProduct && 'ürün',
    (!anyProduct || emptyLine) && (emptyLine && !isPairUnit(prodOf(emptyLine.productId)?.unit) ? 'miktar' : 'numara adetleri'),
  ].filter(Boolean) as string[];

  const copyLast = () => {
    if (!lastOrder) return;
    setLines(linesFromOrder(lastOrder));
  };

  const resumeDraft = () => {
    if (!draft) return;
    setCustomerId(draft.customerId || '');
    setLines(draft.lines?.length ? draft.lines.map(l => ({ ...newLine(), ...l })) : [newLine()]);
    setTermin(draft.termin || ''); setNotes(draft.notes || '');
    setDraft(null); draftReady.current = true;
  };
  const dropDraft = () => {
    try { localStorage.removeItem(DRAFT_KEY); } catch { /* yok */ }
    setDraft(null); draftReady.current = true;
  };

  const handleSubmit = async () => {
    const built = buildOrderBody({ customerId, lines, products, requestedDeliveryDate: termin, notes, partVariants: partMaterials });
    if ('error' in built) { setErrorMsg(built.error); return; }
    setSaving(true);
    try {
      const res = await fetch('/api/orders', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(built.body) });
      const data = await res.json().catch(() => ({}));
      if (data.id) {
        draftReady.current = false;
        try { localStorage.removeItem(DRAFT_KEY); } catch { /* yok */ }
        router.replace(`/orders/${data.id}?yeni=1`);
      } else {
        setErrorMsg(data.error || 'Sipariş kaydedilemedi');
        setSaving(false);
      }
    } catch {
      setErrorMsg('Bağlantı hatası, tekrar deneyin');
      setSaving(false);
    }
  };

  const customerItems = useMemo(() => customers.map((c: any) => ({ id: c.id, label: c.name, sub: c.phone || undefined })), [customers]);
  const productItems = useMemo(() => products.map((p: any) => ({ id: p.id, label: p.code ? `${p.code} — ${p.name}` : p.name, sub: [orderUnit(p.unit), productColors(p).join(', ')].filter(Boolean).join(' · ') })), [products]);
  const draftCustomer = draft ? customers.find((c: any) => c.id === draft.customerId)?.name : null;

  return (
    <AppShell>
      <div className="space-y-4 max-w-3xl mx-auto">
        <div className="flex items-center gap-3">
          <BackLink variant="icon" href="/orders" label="Siparişler" />
          <h1 className="page-title">Yeni Sipariş</h1>
        </div>

        {draft && (
          <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 flex items-center gap-3 flex-wrap" data-testid="order-draft" role="status">
            <p className="flex-1 min-w-0 text-amber-900"><b>Yarım kalmış bir sipariş var</b>{draftCustomer ? ` (${draftCustomer})` : ''}. Kaldığınız yerden devam edilsin mi?</p>
            <button type="button" onClick={resumeDraft} data-testid="order-draft-resume" className="px-3 py-2 bg-amber-600 hover:bg-amber-700 text-white rounded-lg text-sm font-semibold">Devam et</button>
            <button type="button" onClick={dropDraft} data-testid="order-draft-drop" className="px-3 py-2 bg-white border border-amber-300 text-amber-900 rounded-lg text-sm font-medium">Sil, yeniden başla</button>
          </div>
        )}

        {/* 1. Müşteri */}
        <section className="bg-white rounded-xl p-4 shadow-card border border-ink-200/80 space-y-3">
          <h2 className="font-semibold text-ink-800">1. Müşteri <span className="text-red-500">*</span></h2>
          <Picker items={customerItems} value={customerId} onChange={setCustomerId} tid="order-customer"
            placeholder={loaded ? 'Müşteri adı yazın…' : 'Yükleniyor…'} empty="Bu adla müşteri yok. Önce Cariler'den ekleyin." />
          {lastOrder && (
            <div className="flex items-center gap-3 flex-wrap rounded-lg bg-ink-50 border border-ink-200 px-3 py-2.5" data-testid="order-last">
              <p className="flex-1 min-w-0 text-sm text-ink-700">
                Son siparişi ({new Date(lastOrder.createdAt).toLocaleDateString('tr-TR')}): <b>{orderBrief(lastOrder, products)}</b> · {formatQty(lastOrder.totalQuantity, lastOrder.unit ?? 'çift')}
              </p>
              <button type="button" onClick={copyLast} data-testid="order-copy-last"
                className="px-3 py-2 rounded-lg bg-white border border-brand-300 text-brand-800 text-sm font-semibold hover:bg-brand-50">Aynısını getir</button>
            </div>
          )}
        </section>

        {/* 2. Ürünler, renk ve numaralar */}
        {lines.map((l, i) => {
          const p = prodOf(l.productId);
          const pairLine = !p || isPairUnit(p.unit);
          const sizes = productSizes(p);
          const colors = productColors(p);
          const f = fill[l.key] ?? { from: sizes[0] ?? '', to: sizes[sizes.length - 1] ?? '', n: '' };
          const setF = (patch: Partial<typeof f>) => setFill(x => ({ ...x, [l.key]: { ...f, ...patch } }));
          const total = lineTotal(l, p);
          return (
            <section key={l.key} className="bg-white rounded-xl p-4 shadow-card border border-ink-200/80 space-y-4" data-testid={`order-line-${i}`}>
              <div className="flex items-center gap-2">
                <h2 className="font-semibold text-ink-800 flex-1">{lines.length > 1 ? `Kalem ${i + 1}` : '2. Ürün'} <span className="text-red-500">*</span></h2>
                {total > 0 && <span className="text-sm font-bold text-brand-700 bg-brand-50 px-2.5 py-1 rounded-lg" data-testid={`order-line-total-${i}`}>{formatQty(total, orderUnit(p?.unit))}</span>}
                {lines.length > 1 && (
                  <button type="button" onClick={() => setLines(ls => ls.filter(x => x.key !== l.key))} data-testid={`order-line-remove-${i}`}
                    aria-label={`Kalem ${i + 1} sil`} className="p-2 text-red-600 hover:bg-red-50 rounded-lg"><Trash2 className="w-4 h-4" /></button>
                )}
              </div>
              <Picker items={productItems} value={l.productId} tid={`order-product-${i}`}
                onChange={id => setLine(l.key, { productId: id, color: '', sizes: {}, qty: '' })}
                placeholder={loaded ? 'Ürün kodu ya da adı yazın…' : 'Yükleniyor…'} empty="Bu adla ürün yok. Önce Ürünler'den ekleyin." />

              {p && pairLine && (
                <>
                  <div className="space-y-2">
                    <p className="text-sm font-medium text-ink-700">Renk</p>
                    <div className="flex flex-wrap gap-2">
                      {colors.map(c => (
                        <button key={c} type="button" onClick={() => setLine(l.key, { color: l.color === c ? '' : c })} data-testid={`order-color-${i}-${c}`}
                          aria-pressed={l.color === c}
                          className={`px-4 py-2 rounded-full border-2 text-sm font-semibold ${l.color === c ? 'border-brand-700 bg-brand-700 text-white' : 'border-ink-200 bg-white text-ink-700 hover:border-brand-400'}`}>{c}</button>
                      ))}
                      <input value={colors.includes(l.color) ? '' : l.color} onChange={e => setLine(l.key, { color: e.target.value })} data-testid={`order-color-${i}-other`}
                        placeholder={colors.length ? 'Başka renk' : 'Renk yazın (ör. Siyah)'} maxLength={100}
                        className="min-w-0 w-40 px-3 py-2 border border-ink-200 rounded-full text-sm outline-none focus:ring-2 focus:ring-brand-600" />
                    </div>
                    {colors.length === 0 && <p className="text-xs text-ink-400">Ürün kartında renkleri yazarsanız burada tek dokunuşla seçilir.</p>}
                  </div>

                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-medium text-ink-700">Numaralar</p>
                      {total > 0 && <button type="button" onClick={() => setLine(l.key, { sizes: {} })} data-testid={`order-clear-${i}`} className="text-sm text-ink-500 hover:text-red-600 underline">Temizle</button>}
                    </div>
                    {/* Hızlı doldur: "38 ile 42 arası her numaradan 20" */}
                    <div className="flex flex-wrap items-center gap-2 rounded-lg bg-ink-50 border border-ink-200 px-3 py-2 text-sm text-ink-700" data-testid={`order-fill-box-${i}`}>
                      <select value={f.from} onChange={e => setF({ from: e.target.value })} aria-label="Başlangıç numarası" data-testid={`order-fill-from-${i}`}
                        className="px-2 py-1.5 border border-ink-200 rounded-lg bg-white">{sizes.map(s => <option key={s}>{s}</option>)}</select>
                      <span>ile</span>
                      <select value={f.to} onChange={e => setF({ to: e.target.value })} aria-label="Bitiş numarası" data-testid={`order-fill-to-${i}`}
                        className="px-2 py-1.5 border border-ink-200 rounded-lg bg-white">{sizes.map(s => <option key={s}>{s}</option>)}</select>
                      <span>arası her numaradan</span>
                      <input value={f.n} onChange={e => setF({ n: e.target.value.replace(/\D/g, '').slice(0, 5) })} inputMode="numeric" placeholder="20"
                        aria-label="Her numaradan adet" data-testid={`order-fill-n-${i}`} className="w-16 px-2 py-1.5 border border-ink-200 rounded-lg text-center bg-white" />
                      <button type="button" disabled={!Number(f.n)} onClick={() => setLine(l.key, { sizes: fillRange(sizes, l.sizes, f.from, f.to, Number(f.n)) })}
                        data-testid={`order-fill-${i}`} className="px-3 py-1.5 bg-brand-700 hover:bg-brand-800 disabled:opacity-40 text-white rounded-lg font-semibold">Doldur</button>
                    </div>
                    {/* D-1: her numara ayrı kart, büyük + / - */}
                    <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 gap-2">
                      {sizes.map(s => {
                        const v = l.sizes[s] ?? '';
                        return (
                          <div key={s} className={`rounded-xl border-2 p-1.5 text-center ${Number(v) > 0 ? 'border-brand-500 bg-brand-50' : 'border-ink-200 bg-white'}`}>
                            <p className="text-xs font-semibold text-ink-500">{s} no</p>
                            <input value={v} inputMode="numeric" placeholder="0" aria-label={`${s} numara adet`} data-testid={`order-size-${i}-${s}`}
                              onChange={e => setLine(l.key, { sizes: { ...l.sizes, [s]: e.target.value.replace(/\D/g, '').slice(0, 5) } })}
                              className="w-full text-center text-xl font-bold text-ink-900 bg-transparent outline-none py-0.5" />
                            <div className="flex gap-1">
                              <button type="button" onClick={() => setLine(l.key, { sizes: bump(l.sizes, s, -1) })} aria-label={`${s} bir azalt`}
                                className="flex-1 h-9 rounded-lg bg-ink-100 hover:bg-ink-200 text-lg font-bold text-ink-700">−</button>
                              <button type="button" onClick={() => setLine(l.key, { sizes: bump(l.sizes, s, 1) })} aria-label={`${s} bir artır`} data-testid={`order-plus-${i}-${s}`}
                                className="flex-1 h-9 rounded-lg bg-ink-100 hover:bg-ink-200 text-lg font-bold text-ink-700">+</button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </>
              )}

              {p && !pairLine && (
                <div className="space-y-2">
                  <label className="text-sm font-medium text-ink-700" htmlFor={`qty-${l.key}`}>Miktar ({orderUnit(p.unit)})</label>
                  <input id={`qty-${l.key}`} value={l.qty} onChange={e => setLine(l.key, { qty: e.target.value })} inputMode="decimal"
                    placeholder={unitDecimals(p.unit) ? 'örn. 1250,5' : 'örn. 500'} data-testid={i === 0 ? 'order-quantity' : `order-quantity-${i}`}
                    className={`${inputCls} text-lg`} />
                  <p className="text-xs text-ink-500">{total ? formatQty(total, orderUnit(p.unit)) : unitDecimals(p.unit) ? 'En fazla 3 ondalık girilebilir.' : 'Tam sayı girin.'}</p>
                </div>
              )}
            </section>
          );
        })}

        <button type="button" data-testid="order-add-line"
          onClick={() => setLines(ls => [...ls, newLine(ls[ls.length - 1]?.productId ?? '')])}
          className="w-full flex items-center justify-center gap-2 py-3 rounded-xl border-2 border-dashed border-ink-300 text-ink-700 font-semibold hover:border-brand-500 hover:text-brand-800 hover:bg-brand-50">
          <Plus className="w-5 h-5" /> Başka ürün ya da renk ekle
        </button>

        {/* 3. Termin ve not */}
        <section className="bg-white rounded-xl p-4 shadow-card border border-ink-200/80 space-y-3">
          <div>
            <label className="block text-sm font-medium text-ink-700 mb-1" htmlFor="order-termin">Ne zamana? (termin)</label>
            <input id="order-termin" type="date" value={termin} onChange={e => setTermin(e.target.value)} data-testid="order-termin" className={inputCls} />
          </div>
          <div>
            <label className="block text-sm font-medium text-ink-700 mb-1" htmlFor="order-notes">Not</label>
            <textarea id="order-notes" value={notes} onChange={e => setNotes(e.target.value)} rows={2} placeholder="İsterseniz not yazın…" data-testid="order-notes"
              className={`${inputCls} resize-none`} />
          </div>
        </section>

        {/* Hammadde: yalnız tek kalemli çift siparişte; çoğu kullanıcı açmaz */}
        {parts.length > 0 && (
          <details className="bg-white rounded-xl shadow-card border border-ink-200/80 group" data-testid="order-advanced">
            <summary className="cursor-pointer select-none px-4 py-3 font-semibold text-ink-700 flex items-center gap-2">
              <Package className="w-4 h-4 text-ink-400" /> Gelişmiş: hammadde seçimi
              <span className="text-xs font-normal text-ink-400">(ürün reçetesindeki hammadde seçili gelir)</span>
            </summary>
            <div className="px-4 pb-4 space-y-3">
              {parts.map((part: any) => {
                const selectedMatId = partMaterials[part.id] ?? '';
                const selectedMat = materials.find((m: any) => m.id === selectedMatId);
                const stock = selectedMat?.stock ?? part.material?.stock ?? null;
                const need = selectedMatId && singleTotal > 0 ? Math.round(partNeedKg(part, singleTotal) * 1000) / 1000 : null;
                return (
                  <div key={part.id} className="space-y-1.5">
                    <span className="text-xs font-semibold text-ink-600 uppercase tracking-wide">{part.name}</span>
                    <select value={selectedMatId} onChange={e => setPartMaterials(prev => ({ ...prev, [part.id]: e.target.value }))}
                      className="w-full px-3 py-2 border border-ink-200 rounded-lg text-sm focus:ring-2 focus:ring-brand-600 outline-none bg-white">
                      <option value="">— Seç —</option>
                      {materials.map((m: any) => <option key={m.id} value={m.id}>{m.name}</option>)}
                    </select>
                    {need != null && (
                      <p className="text-xs text-ink-600" data-testid="new-order-material-need">
                        Gerekli: <b>{fmtKg(need)}</b>
                        {stock !== null && need > stock && <span className="text-red-600"> · Eksik: {fmtKg(Math.round((need - stock) * 1000) / 1000)}</span>}
                        {stock !== null && <span className="text-ink-400"> · Stok: {fmtKg(stock)}</span>}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          </details>
        )}

        {/* D-3 / A-6: kaydet hep altta, eksik varsa ne olduğu yazılır */}
        <StickySaveBar summaryLabel="Toplam" summaryValue={<span data-testid="order-total">{totalText}</span>} onSave={handleSubmit}
          saving={saving} disabled={missing.length > 0} saveLabel="Siparişi Oluştur">
          {missing.length > 0 && <span className="text-sm text-ink-500 hidden sm:inline" data-testid="order-missing">Eksik: {missing.join(', ')}</span>}
        </StickySaveBar>
        {missing.length > 0 && <p className="sm:hidden -mt-2 text-sm text-ink-500 text-center" aria-hidden="true">Eksik: {missing.join(', ')}</p>}
      </div>

      {errorMsg && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/40" onClick={() => setErrorMsg('')} />
          <div role="alertdialog" aria-modal="true" className="relative bg-white rounded-2xl shadow-2xl w-full max-w-sm p-6 space-y-4 border border-ink-200/80">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-full bg-red-100 flex items-center justify-center flex-shrink-0">
                <AlertTriangle className="w-5 h-5 text-red-600" />
              </div>
              <div>
                <h3 className="font-semibold text-ink-800 mb-1">Kaydedilemedi</h3>
                <p className="text-sm text-ink-600">{errorMsg}</p>
              </div>
            </div>
            <button onClick={() => setErrorMsg('')} className="w-full py-2 bg-ink-700 hover:bg-ink-800 text-white rounded-lg text-sm font-medium">
              <X className="w-4 h-4 inline mr-1" />Tamam
            </button>
          </div>
        </div>
      )}
    </AppShell>
  );
}
