'use client';

// Gelen e-belge kalemlerini hammaddeye / ürüne eşleştirme satırları: alıştaki fatura eşleştirmesi ve
// gelen irsaliyenin mal kabulü aynı bileşeni kullanır. İrsaliyede fiyat yoktur (priceless).
import { useMemo, useState } from 'react';
import SearchPicker, { inputCls } from '@/app/components/search-picker';
import DecimalInput from '@/app/components/decimal-input';
import { AlertTriangle } from '@/app/components/icons';
import { MATERIAL_UNITS, isMaterialUnit } from '@/lib/material-units';
import { unitFactor, type MatchAction } from '@/lib/einvoice/item-match';
import UnitSelect from '@/app/components/unit-select';
import { ALL_UNIT_KEYS } from '@/lib/units';

const fmt = (n: number, d = 2) => (Number(n) || 0).toLocaleString('tr-TR', { minimumFractionDigits: d, maximumFractionDigits: Math.max(d, 4) });
const fmtQty = (n: number) => (Number(n) || 0).toLocaleString('tr-TR', { maximumFractionDigits: 4 });

export type Choice = { action: MatchAction; materialId: string; productId: string; factor: string; newName: string; newUnit: string };

const SOURCE_LABEL: Record<string, string> = {
  memory: 'Bu tedarikçinin önceki belgesinden',
  name: 'Ad benzerliğinden önerildi',
  service: 'Hizmet / masraf kalemi gibi görünüyor',
};

/** Sunucunun önerisinden (ya da saklı eşleşmeden) başlangıç seçimleri */
export function initialChoices(lines: any[]): Record<number, Choice> {
  const c: Record<number, Choice> = {};
  for (const l of lines) {
    const s = l.suggestion ?? { action: 'new', factor: 1 };
    c[l.i] = {
      action: s.action,
      materialId: s.materialId ?? '',
      productId: s.productId ?? '',
      factor: String(s.factor ?? 1),
      newName: l.name,
      newUnit: l.unit && (s.action === 'newProduct' || isMaterialUnit(l.unit)) ? l.unit : 'adet',
    };
  }
  return c;
}

const isNew = (c: Choice) => c.action === 'new' || c.action === 'newProduct';
type ActionButton = readonly [MatchAction, string];
const ACTIONS: ActionButton[] = [['material', 'Mevcut hammadde'], ['new', 'Yeni hammadde'], ['product', 'Ürün'], ['skip', 'Stoğa girmesin']];
const TRADE_ACTIONS: ActionButton[] = [['product', 'Mevcut ürün'], ['newProduct', 'Yeni ürün'], ['skip', 'Stoğa girmesin']];

/** Kalemin hedef stok birimi (seçime göre) */
function targetUnit(view: any, c: Choice): string | null {
  if (c.action === 'material') return view.materials.find((m: any) => m.id === c.materialId)?.unit || 'kg';
  if (c.action === 'product') return view.products.find((p: any) => p.id === c.productId)?.unit || 'adet';
  if (isNew(c)) return c.newUnit;
  return null;
}

/** API'ye gönderilecek seçimler */
export function matchPayload(view: any, choices: Record<number, Choice>) {
  return view.lines.map((l: any) => {
    const c = choices[l.i];
    const auto = unitFactor(l.unit, targetUnit(view, c));
    return {
      i: l.i, action: c.action,
      materialId: c.action === 'material' ? c.materialId || null : null,
      productId: c.action === 'product' ? c.productId || null : null,
      factor: auto ?? c.factor,
      newName: isNew(c) ? c.newName : undefined,
      newUnit: isNew(c) ? c.newUnit : undefined,
    };
  });
}

/** Kalem kartları: işlem düğmeleri, hammadde/ürün seçimi, birim dönüşümü */
export function LineMatchList({ view, choices, setChoices, priceless, sign = '+' }: {
  view: any;
  choices: Record<number, Choice>;
  setChoices: (fn: (c: Record<number, Choice>) => Record<number, Choice>) => void;
  /** İrsaliye: tutar gösterilmez */
  priceless?: boolean;
  sign?: '+' | '−';
}) {
  const matItems = useMemo(() => (view?.materials ?? []).map((m: any) => ({ id: m.id, label: m.name, sub: [m.unit || 'kg', `stok ${fmtQty(m.stock)}`, m.pricePerKg != null ? `${fmt(m.pricePerKg)} ${m.currency}` : null].filter(Boolean).join(' · ') })), [view]);
  const prodItems = useMemo(() => (view?.products ?? []).map((p: any) => ({ id: p.id, label: p.name, sub: [p.code, p.unit].filter(Boolean).join(' · ') })), [view]);
  const set = (i: number, patch: Partial<Choice>) => setChoices(c => ({ ...c, [i]: { ...c[i], ...patch } }));
  return (<>
    {view.lines.map((l: any) => {
      const c = choices[l.i];
      if (!c) return null;
      const tu = targetUnit(view, c);
      const auto = tu ? unitFactor(l.unit, tu) : 1;
      const src = l.suggestion?.source;
      return (
        <div key={l.i} className="border border-ink-200 rounded-lg p-3 space-y-2" data-testid="match-line">
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
            <span className="text-xs text-ink-400">{l.i}.</span>
            <span className="font-semibold text-ink-800">{l.name}</span>
            {l.code && <span className="text-xs font-mono text-ink-400">{l.code}</span>}
            <span className="ml-auto text-sm tabular-nums text-ink-700">{fmtQty(l.qty)} {l.unit ?? l.unitCode ?? ''}{priceless ? '' : ` · ${fmt(l.net)} ${view.docCurrency || view.currency}`}</span>
          </div>
          {src && SOURCE_LABEL[src] && <p className="text-xs text-sky-700">{SOURCE_LABEL[src]}</p>}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
            {(view.trade ? [...(view.materials.length ? [ACTIONS[0]] : []), ...TRADE_ACTIONS] : ACTIONS).map(([a, label]) => (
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
          {isNew(c) && (
            <div className="grid grid-cols-[1fr_auto] gap-2">
              <input className={inputCls} value={c.newName} onChange={e => set(l.i, { newName: e.target.value })} placeholder={c.action === 'new' ? 'Hammadde adı' : 'Ürün adı'} data-testid="match-new-name" />
              <UnitSelect className={inputCls} value={c.newUnit} units={c.action === 'newProduct' ? ALL_UNIT_KEYS : MATERIAL_UNITS} onChange={newUnit => set(l.i, { newUnit })} testid="match-new-unit" />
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
              <p className="text-xs text-ink-500">Stoğa {sign}{fmtQty(l.qty * auto)} {tu}</p>
            )
          )}
        </div>
      );
    })}
  </>);
}

/** Seçim durumu (kısa yol) */
export function useChoices() {
  return useState<Record<number, Choice>>({});
}
