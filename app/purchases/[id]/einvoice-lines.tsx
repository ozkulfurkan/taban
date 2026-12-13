'use client';

// Gelen e-faturadan kaydedilen alışın fatura kalemleri ve "Hammaddeyle eşleştir" penceresi.
// Eşleştirme stoğa hammadde / ürün girer; alış toplamı (fatura tutarı) değişmez.
import { useEffect, useMemo, useState } from 'react';
import { useSession } from 'next-auth/react';
import { hasFullAccess } from '@/lib/access';
import SearchPicker, { inputCls } from '@/app/components/search-picker';
import DecimalInput from '@/app/components/decimal-input';
import { Loader2, X, Package, AlertTriangle } from '@/app/components/icons';
import { MATERIAL_UNITS, isMaterialUnit } from '@/lib/material-units';
import { unitFactor, unitFromCode, type MatchAction } from '@/lib/einvoice/item-match';

const fmt = (n: number, d = 2) => (Number(n) || 0).toLocaleString('tr-TR', { minimumFractionDigits: d, maximumFractionDigits: Math.max(d, 4) });
const fmtQty = (n: number) => (Number(n) || 0).toLocaleString('tr-TR', { maximumFractionDigits: 4 });

type Line = { i: number; name: string; code: string | null; qty: number; unitCode: string | null; unitPrice: number; net: number; vatRate: number | null;
  match?: { action: MatchAction; materialId?: string | null; productId?: string | null; factor: number } };

/** Alış detayında fatura kalemleri kartı */
export function EInvoiceLinesCard({ purchase, purchaseMaterials, onSaved }: { purchase: any; purchaseMaterials: any[]; onSaved: () => void }) {
  const doc = purchase.incomingDocument;
  const [open, setOpen] = useState(false);
  const { data: session } = useSession() || {};
  const canManage = hasFullAccess(session?.user as any);
  if (!doc) return null;
  const lines: Line[] | null = Array.isArray(doc.lines) ? doc.lines : null;
  const matched = !!doc.matchedAt;
  const nameOf = (m: Line['match']) => {
    if (!m || m.action === 'skip') return null;
    const pm = purchaseMaterials.find(x => (m.materialId && x.materialId === m.materialId) || (m.productId && x.productId === m.productId));
    return pm?.material?.name ?? pm?.product?.name ?? null;
  };

  return (
    <div className="bg-white rounded-xl shadow-card overflow-hidden border border-ink-200/80" data-testid="einvoice-lines">
      <div className="flex flex-wrap items-center gap-2 px-4 py-3 border-b border-ink-100">
        <h3 className="font-semibold text-ink-800 text-sm">e-Fatura kalemleri</h3>
        {matched ? (
          <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-xs font-medium" data-testid="einvoice-lines-status">Stoğa işlendi</span>
        ) : (
          <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-xs font-medium" data-testid="einvoice-lines-status">Eşleştirilmedi, stok değişmedi</span>
        )}
        {canManage && (
          <button onClick={() => setOpen(true)} data-testid="einvoice-match-open"
            className="ml-auto flex items-center gap-1.5 px-3 py-1.5 bg-brand-700 hover:bg-brand-800 text-white rounded-lg text-sm font-medium">
            <Package className="w-4 h-4" /> {matched ? 'Eşleştirmeyi düzenle' : 'Hammaddeyle eşleştir'}
          </button>
        )}
      </div>
      {lines ? (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-xs font-semibold text-ink-500 bg-ink-50 border-b">
                <th className="px-4 py-2 text-center w-8">#</th>
                <th className="px-4 py-2 text-left">Kalem</th>
                <th className="px-4 py-2 text-right">Miktar</th>
                <th className="px-4 py-2 text-right">Birim fiyat</th>
                <th className="px-4 py-2 text-right">Tutar</th>
                {matched && <th className="px-4 py-2 text-left">Stok</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-ink-100">
              {lines.map(l => (
                <tr key={l.i} data-testid="einvoice-line">
                  <td className="px-4 py-2 text-center text-xs text-ink-400">{l.i}</td>
                  <td className="px-4 py-2">
                    <p className="font-medium text-ink-700">{l.name}</p>
                    {l.code && <p className="text-xs font-mono text-ink-400">{l.code}</p>}
                  </td>
                  <td className="px-4 py-2 text-right tabular-nums">{fmtQty(l.qty)} {unitFromCode(l.unitCode) ?? l.unitCode ?? ''}</td>
                  <td className="px-4 py-2 text-right tabular-nums text-ink-600">{fmt(l.unitPrice)}</td>
                  <td className="px-4 py-2 text-right tabular-nums font-semibold text-ink-700">{fmt(l.net)} {purchase.currency}</td>
                  {matched && (
                    <td className="px-4 py-2 text-xs">
                      {l.match?.action === 'skip' || !l.match ? <span className="text-ink-400">Stok dışı</span>
                        : <span className="text-emerald-800 font-medium">→ {nameOf(l.match) ?? (l.match.action === 'product' ? 'Ürün' : 'Hammadde')}</span>}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="px-4 py-4 text-sm text-ink-500">Kalemler faturadan okunmadı. Görmek için &quot;Hammaddeyle eşleştir&quot;i açın.</p>
      )}
      {!matched && (
        <p className="px-4 py-2 text-xs text-ink-500 bg-ink-50/60 border-t border-ink-100">
          Faturadaki mallar hammadde ya da ürün olarak eşleştirilince stoğa girer. Nakliye, hizmet gibi kalemler stok dışı bırakılabilir. Alış tutarı değişmez.
        </p>
      )}
      {open && <MatchModal purchaseId={purchase.id} onClose={() => setOpen(false)} onSaved={() => { setOpen(false); onSaved(); }} />}
    </div>
  );
}

type Choice = { action: MatchAction; materialId: string; productId: string; factor: string; newName: string; newUnit: string };

const SOURCE_LABEL: Record<string, string> = {
  memory: 'Bu tedarikçinin önceki faturasından',
  name: 'Ad benzerliğinden önerildi',
  service: 'Hizmet / masraf kalemi gibi görünüyor',
};

function MatchModal({ purchaseId, onClose, onSaved }: { purchaseId: string; onClose: () => void; onSaved: () => void }) {
  const [view, setView] = useState<any>(null);
  const [error, setError] = useState('');
  const [choices, setChoices] = useState<Record<number, Choice>>({});
  const [updatePrices, setUpdatePrices] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    fetch(`/api/purchases/${purchaseId}/einvoice-lines`).then(async r => {
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setError(d?.error || 'Fatura kalemleri alınamadı'); return; }
      setView(d);
      const c: Record<number, Choice> = {};
      for (const l of d.lines) {
        const s = l.suggestion ?? { action: 'new', factor: 1 };
        const lineUnit = l.unit && isMaterialUnit(l.unit) ? l.unit : 'adet';
        c[l.i] = {
          action: s.action,
          materialId: s.materialId ?? '',
          productId: s.productId ?? '',
          factor: String(s.factor ?? 1),
          newName: l.name,
          newUnit: lineUnit,
        };
      }
      setChoices(c);
    }).catch(() => setError('Fatura kalemleri alınamadı'));
  }, [purchaseId]);

  const matItems = useMemo(() => (view?.materials ?? []).map((m: any) => ({ id: m.id, label: m.name, sub: `${m.unit || 'kg'} · stok ${fmtQty(m.stock)} · ${fmt(m.pricePerKg)} ${m.currency}` })), [view]);
  const prodItems = useMemo(() => (view?.products ?? []).map((p: any) => ({ id: p.id, label: p.name, sub: [p.code, p.unit].filter(Boolean).join(' · ') })), [view]);
  const set = (i: number, patch: Partial<Choice>) => setChoices(c => ({ ...c, [i]: { ...c[i], ...patch } }));

  /** Kalem birimi ile hedef birim arasında otomatik dönüşüm yoksa elle katsayı istenir */
  const targetUnit = (l: any, c: Choice): string | null => {
    if (c.action === 'material') return view.materials.find((m: any) => m.id === c.materialId)?.unit || 'kg';
    if (c.action === 'product') return view.products.find((p: any) => p.id === c.productId)?.unit || 'adet';
    if (c.action === 'new') return c.newUnit;
    return null;
  };

  const save = async () => {
    setSaving(true); setError('');
    try {
      const lines = view.lines.map((l: any) => {
        const c = choices[l.i];
        const auto = unitFactor(l.unit, targetUnit(l, c));
        return {
          i: l.i, action: c.action,
          materialId: c.action === 'material' ? c.materialId || null : null,
          productId: c.action === 'product' ? c.productId || null : null,
          factor: auto ?? c.factor,
          newName: c.action === 'new' ? c.newName : undefined,
          newUnit: c.action === 'new' ? c.newUnit : undefined,
        };
      });
      const r = await fetch(`/api/purchases/${purchaseId}/einvoice-lines`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ lines, updatePrices: updatePrices && !view.isReturn }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setError(d?.error || 'Eşleştirme kaydedilemedi'); return; }
      onSaved();
    } finally { setSaving(false); }
  };

  const stockCount = view ? view.lines.filter((l: any) => choices[l.i]?.action !== 'skip').length : 0;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4">
      <div className="absolute inset-0 bg-black/40" onClick={onClose} />
      <div role="dialog" aria-modal="true" data-testid="einvoice-match"
        className="relative bg-white rounded-xl shadow-2xl w-full max-w-3xl max-h-[92vh] flex flex-col border border-ink-200/80">
        <div className="flex items-center justify-between px-5 py-3 border-b">
          <div>
            <h3 className="text-lg font-semibold text-ink-800">Hammaddeyle eşleştir</h3>
            {view && <p className="text-xs text-ink-500">{view.documentNo}{view.isReturn ? ' · iade: stoktan düşülür' : ''}</p>}
          </div>
          <button onClick={onClose} className="text-ink-400 hover:text-ink-600 p-1" aria-label="Kapat"><X className="w-5 h-5" /></button>
        </div>

        <div className="flex-1 overflow-y-auto px-4 sm:px-5 py-4 space-y-3">
          {!view && !error && <div className="flex justify-center py-10"><Loader2 className="w-6 h-6 animate-spin text-ink-400" /></div>}
          {view?.lines.map((l: any) => {
            const c = choices[l.i];
            if (!c) return null;
            const tu = targetUnit(l, c);
            const auto = tu ? unitFactor(l.unit, tu) : 1;
            const src = l.suggestion?.source;
            return (
              <div key={l.i} className="border border-ink-200 rounded-lg p-3 space-y-2" data-testid="match-line">
                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
                  <span className="text-xs text-ink-400">{l.i}.</span>
                  <span className="font-semibold text-ink-800">{l.name}</span>
                  {l.code && <span className="text-xs font-mono text-ink-400">{l.code}</span>}
                  <span className="ml-auto text-sm tabular-nums text-ink-700">{fmtQty(l.qty)} {l.unit ?? l.unitCode ?? ''} · {fmt(l.net)} {view.currency}</span>
                </div>
                {src && SOURCE_LABEL[src] && <p className="text-xs text-sky-700">{SOURCE_LABEL[src]}</p>}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                  {([['material', 'Mevcut hammadde'], ['new', 'Yeni hammadde'], ['product', 'Ürün'], ['skip', 'Stoğa girmesin']] as const).map(([a, label]) => (
                    <button key={a} type="button" onClick={() => set(l.i, { action: a })} data-testid={`match-${a}`}
                      className={`px-2 py-1.5 rounded-lg text-sm font-medium border ${c.action === a ? 'bg-brand-700 border-brand-700 text-white' : 'bg-white border-ink-200 text-ink-700 hover:bg-ink-50'}`}>
                      {label}
                    </button>
                  ))}
                </div>
                {c.action === 'material' && (
                  <SearchPicker items={matItems} value={c.materialId} onChange={id => set(l.i, { materialId: id })}
                    placeholder="Hammadde ara" tid="match-material" empty="Hammadde bulunamadı" />
                )}
                {c.action === 'product' && (
                  <SearchPicker items={prodItems} value={c.productId} onChange={id => set(l.i, { productId: id })}
                    placeholder="Ürün ara" tid="match-product" empty="Ürün bulunamadı" />
                )}
                {c.action === 'new' && (
                  <div className="grid grid-cols-[1fr_auto] gap-2">
                    <input className={inputCls} value={c.newName} onChange={e => set(l.i, { newName: e.target.value })} placeholder="Hammadde adı" data-testid="match-new-name" />
                    <select className={inputCls} value={c.newUnit} onChange={e => set(l.i, { newUnit: e.target.value })} data-testid="match-new-unit">
                      {MATERIAL_UNITS.map(u => <option key={u} value={u}>{u}</option>)}
                    </select>
                  </div>
                )}
                {c.action !== 'skip' && tu && (c.action !== 'material' || c.materialId) && (c.action !== 'product' || c.productId) && (
                  auto == null ? (
                    <div className="flex flex-wrap items-center gap-2 text-sm bg-amber-50 border border-amber-200 rounded-lg px-3 py-2" data-testid="match-factor">
                      <AlertTriangle className="w-4 h-4 text-amber-600" />
                      <span>Birimler farklı: 1 {l.unit ?? l.unitCode ?? 'birim'} =</span>
                      <DecimalInput className="w-24 px-2 py-1 border border-ink-200 rounded-md text-right" value={c.factor} onChange={e => set(l.i, { factor: e.target.value })} />
                      <span>{tu}</span>
                      <span className="text-ink-500">→ stoğa {fmtQty(l.qty * (Number(c.factor) || 0))} {tu}</span>
                    </div>
                  ) : (
                    <p className="text-xs text-ink-500">Stoğa {view.isReturn ? '−' : '+'}{fmtQty(l.qty * auto)} {tu}</p>
                  )
                )}
              </div>
            );
          })}
        </div>

        <div className="border-t px-4 sm:px-5 py-3 space-y-2">
          {error && <p className="text-sm text-red-600" data-testid="match-error">{error}</p>}
          {view && !view.isReturn && (
            <label className="flex items-center gap-2 text-sm text-ink-700">
              <input type="checkbox" checked={updatePrices} onChange={e => setUpdatePrices(e.target.checked)} data-testid="match-update-prices" />
              Seçilen hammaddelerin fiyatını fatura fiyatıyla güncelle
            </label>
          )}
          <div className="flex items-center gap-3">
            <span className="text-xs text-ink-500 mr-auto">{view ? `${stockCount} kalem stoğa, ${view.lines.length - stockCount} kalem stok dışı. Alış tutarı değişmez.` : ''}</span>
            <button onClick={onClose} className="px-4 py-2 border border-ink-200 text-ink-600 rounded-lg text-sm hover:bg-ink-50">Vazgeç</button>
            <button onClick={save} disabled={!view || saving} data-testid="match-save"
              className="flex items-center gap-2 px-4 py-2 bg-brand-700 hover:bg-brand-800 text-white rounded-lg text-sm font-medium disabled:opacity-60">
              {saving && <Loader2 className="w-4 h-4 animate-spin" />} Kaydet
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
