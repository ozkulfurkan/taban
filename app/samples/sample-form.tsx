'use client';

// Numune formu (yeni kayıt ve düzenleme): alıcı (müşteri ya da aday), kalemler, stok / ücret seçenekleri.
// Taban üreticisinde renk ve numara dağılımı (çift), hammaddecide kg (ondalık), diğer firmalarda ürünün birimi girilir.
import { useEffect, useState } from 'react';
import SearchPicker from '@/app/components/search-picker';
import DecimalInput from '@/app/components/decimal-input';
import { Loader2, Plus, Trash2 } from '@/app/components/icons';
import { toDateInputValue } from '@/lib/time';
import PartColorPicker from '@/app/components/part-color-picker';
import { colorSlots } from '@/lib/part-colors';
import { productColors, productSizes } from '@/lib/order-entry';
import { formatQty, isPairUnit, orderUnit, unitDecimals } from '@/lib/order-units';
import { isSized, sizeWord } from '@/lib/sizes';
import { usePickLists, type ProductLite } from './shared';

type Line = { productId: string; description: string; color: string; sizes: Record<string, string>; quantity: string; unitPrice: string; unitCost: string };
const emptyLine = (): Line => ({ productId: '', description: '', color: '', sizes: {}, quantity: '', unitPrice: '', unitCost: '' });

export type SampleFormValue = {
  recipientMode: 'customer' | 'prospect';
  customerId: string; prospectName: string; prospectPhone: string; prospectCity: string;
  requestedAt: string; deductStock: boolean; charged: boolean; notes: string;
  lines: Line[];
};

const numStr = (n: unknown) => (n == null || n === '' ? '' : String(n).replace('.', ','));

/** Kayıttan (API yanıtı) form değerine */
export function formFromSample(s: any): SampleFormValue {
  return {
    recipientMode: s.customerId ? 'customer' : 'prospect',
    customerId: s.customerId ?? '', prospectName: s.prospectName ?? '', prospectPhone: s.prospectPhone ?? '', prospectCity: s.prospectCity ?? '',
    requestedAt: toDateInputValue(s.requestedAt), deductStock: !!s.deductStock, charged: !!s.charged,
    notes: s.notes ?? '',
    lines: (s.items ?? []).map((i: any) => ({
      productId: i.productId ?? '', description: i.description ?? '', color: i.color ?? '',
      sizes: Object.fromEntries(Object.entries((i.sizes ?? {}) as Record<string, number>).map(([k, v]) => [k, String(v)])),
      quantity: i.sizes ? '' : numStr(i.quantity), unitPrice: numStr(i.unitPrice), unitCost: numStr(i.unitCost),
    })),
  };
}

const lineQty = (l: Line, material: boolean) => {
  if (!material) {
    const s = Object.values(l.sizes).reduce((a, v) => a + (Number(v) || 0), 0);
    if (s > 0) return s;
  }
  return Number(l.quantity.replace(',', '.')) || 0;
};

export default function SampleForm({ initial, material, defaultUnit = 'çift', busy, error, submitLabel, onSubmit, allowSendNow }: {
  initial?: SampleFormValue; material: boolean; defaultUnit?: string; busy: boolean; error: string; submitLabel: string;
  onSubmit: (body: any, sendNow: boolean) => void; allowSendNow?: boolean;
}) {
  const { customers, products, productOpts } = usePickLists();
  const [v, setV] = useState<SampleFormValue>(initial ?? {
    recipientMode: 'customer', customerId: '', prospectName: '', prospectPhone: '', prospectCity: '',
    requestedAt: toDateInputValue(new Date()), deductStock: true, charged: false, notes: '',
    lines: [emptyLine()],
  });
  const set = (p: Partial<SampleFormValue>) => setV(x => ({ ...x, ...p }));
  const setLine = (i: number, p: Partial<Line>) => setV(x => ({ ...x, lines: x.lines.map((l, n) => (n === i ? { ...l, ...p } : l)) }));

  // Yeni kayıtta müşteri bağlantısı: /samples/new?customerId=…
  useEffect(() => {
    if (initial) return;
    const c = new URLSearchParams(window.location.search).get('customerId');
    if (c) set({ customerId: c, recipientMode: 'customer' });
  }, [initial]);

  const product = (id: string): ProductLite | undefined => products.find(p => p.id === id);
  // Taban üreticisinde her kalem çift sayılır; ürün birimi yalnız varsayılanı çift olmayan ya da başka birimli üründe kullanılır
  const unitOf = (l: Line) => (material ? 'kg' : orderUnit(product(l.productId)?.unit ?? defaultUnit));
  const totals = new Map<string, number>();
  for (const l of v.lines) totals.set(unitOf(l), (totals.get(unitOf(l)) ?? 0) + lineQty(l, material));

  const build = () => ({
    customerId: v.recipientMode === 'customer' ? v.customerId || null : null,
    prospectName: v.recipientMode === 'prospect' ? v.prospectName : null,
    prospectPhone: v.recipientMode === 'prospect' ? v.prospectPhone : null,
    prospectCity: v.recipientMode === 'prospect' ? v.prospectCity : null,
    requestedAt: v.requestedAt, deductStock: v.deductStock, charged: v.charged,
    notes: v.notes,
    items: v.lines.map(l => {
      const sizes = material ? null : Object.fromEntries(Object.entries(l.sizes).filter(([, q]) => q && Number(q) > 0));
      return {
        productId: l.productId || null, description: l.description, color: material ? null : l.color || null,
        sizes: sizes && Object.keys(sizes).length ? sizes : null,
        quantity: sizes && Object.keys(sizes).length ? undefined : l.quantity,
        unitPrice: v.charged ? l.unitPrice : null, unitCost: l.unitCost || null,
      };
    }),
  });

  const box = 'flex items-start gap-2 text-sm text-ink-800 cursor-pointer';
  return (
    <form className="space-y-4" onSubmit={e => { e.preventDefault(); onSubmit(build(), false); }}>
      <section className="card p-4 space-y-3">
        <h2 className="section-title">Alıcı</h2>
        <div className="flex gap-2" role="radiogroup">
          {(['customer', 'prospect'] as const).map(m => (
            <button key={m} type="button" role="radio" aria-checked={v.recipientMode === m} data-testid={`sample-recipient-${m}`}
              onClick={() => set({ recipientMode: m, ...(m === 'prospect' ? { charged: false } : {}) })}
              className={`px-3 py-1.5 rounded-lg border text-sm font-medium ${v.recipientMode === m ? 'border-brand-600 bg-brand-50 text-brand-800' : 'border-ink-200 text-ink-600 hover:bg-ink-50'}`}>
              {m === 'customer' ? 'Kayıtlı müşteri' : 'Aday (henüz müşteri değil)'}
            </button>
          ))}
        </div>
        {v.recipientMode === 'customer' ? (
          <SearchPicker items={customers} value={v.customerId} onChange={id => set({ customerId: id })} placeholder="Müşteri ara" tid="sample-customer" empty="Müşteri bulunamadı" />
        ) : (
          <div className="grid gap-3 md:grid-cols-3">
            <input className="input" placeholder="Firma / kişi adı" value={v.prospectName} onChange={e => set({ prospectName: e.target.value })} data-testid="sample-prospect-name" />
            <input className="input" placeholder="Telefon" value={v.prospectPhone} onChange={e => set({ prospectPhone: e.target.value })} data-testid="sample-prospect-phone" />
            <input className="input" placeholder="Şehir" value={v.prospectCity} onChange={e => set({ prospectCity: e.target.value })} data-testid="sample-prospect-city" />
          </div>
        )}
        <label className="block text-xs text-ink-500 max-w-xs">Talep tarihi
          <input type="date" className="input mt-1" value={v.requestedAt} onChange={e => set({ requestedAt: e.target.value })} data-testid="sample-requested-at" />
        </label>
      </section>

      <section className="card p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="section-title">Numune kalemleri</h2>
          <span className="text-sm text-ink-600" data-testid="sample-total">Toplam: <b>{Array.from(totals.entries()).map(([u, q]) => formatQty(q, u)).join(' + ')}</b></span>
        </div>
        {v.lines.map((l, i) => {
          const p = product(l.productId);
          const unit = unitOf(l);
          const sizes = productSizes(p ?? { id: '', name: '', unit });
          const sized = !material && (p ? isSized(p) : isPairUnit(unit));
          const hasSizes = Object.values(l.sizes).some(q => Number(q) > 0);
          return (
            <div key={i} className="rounded-xl border border-ink-200 p-3 space-y-3" data-testid="sample-line">
              <div className="grid gap-3 md:grid-cols-2 items-start">
                <SearchPicker items={productOpts} value={l.productId} tid={`sample-line-${i}-product`} placeholder={material ? 'Hammadde / ürün ara' : 'Ürün ara'} empty="Ürün bulunamadı"
                  onChange={id => setLine(i, { productId: id, description: '', color: '', ...(product(id) && !isSized(product(id)!) ? { sizes: {} } : {}) })} />
                <input className="input" placeholder={l.productId ? 'Açıklama (isteğe bağlı)' : 'Açıklama (ürün seçmediyseniz)'} value={l.description}
                  onChange={e => setLine(i, { description: e.target.value })} data-testid={`sample-line-${i}-desc`} />
              </div>
              {p?.stock != null && p.trackStock !== false && <p className="text-xs text-ink-500">Stokta: {p.stock.toLocaleString('tr-TR', { maximumFractionDigits: 3 })} {p.unit}</p>}
              {!material && (
                <>
                  <div className="flex gap-2 items-center flex-wrap">
                    <span className="text-xs text-ink-500 self-start mt-2">Renk</span>
                    <div className="flex-1 min-w-0">
                      <PartColorPicker colors={productColors(p)} slots={colorSlots(p)} value={l.color} onChange={c => setLine(i, { color: c })}
                        tid={`sample-line-${i}-color`} maxLength={200} />
                    </div>
                  </div>
                  {sized && <div>
                    <p className="text-xs text-ink-500 mb-1">{sizeWord(unit) === 'numara' ? 'Numara' : 'Beden'} dağılımı ({unit})</p>
                    <div className="flex flex-wrap gap-1.5">
                      {sizes.map(sz => (
                        <label key={sz} className="flex flex-col items-center w-14">
                          <span className="text-[11px] text-ink-500">{sz}</span>
                          <DecimalInput integer min={0} className="input text-center px-1" value={l.sizes[sz] ?? ''} data-testid={`sample-line-${i}-size-${sz}`}
                            onChange={e => setLine(i, { sizes: { ...l.sizes, [sz]: e.target.value } })} />
                        </label>
                      ))}
                    </div>
                  </div>}
                </>
              )}
              <div className="flex gap-3 flex-wrap items-end">
                {(material || !hasSizes) && (
                  <label className="text-xs text-ink-500 w-36">{sized ? `Miktar (${unit}, ${sizeWord(unit)}${sizeWord(unit) === 'numara' ? 'sız' : 'siz'})` : `Miktar (${unit})`}
                    <DecimalInput integer={!unitDecimals(unit)} min={0} className="input mt-1" value={l.quantity} placeholder={material ? '0,5' : ''}
                      onChange={e => setLine(i, { quantity: e.target.value })} data-testid={`sample-line-${i}-qty`} />
                  </label>
                )}
                {v.charged && (
                  <label className="text-xs text-ink-500 w-36">Birim fiyat ({unit})
                    <DecimalInput min={0} className="input mt-1" value={l.unitPrice} onChange={e => setLine(i, { unitPrice: e.target.value })} data-testid={`sample-line-${i}-price`} />
                  </label>
                )}
                <label className="text-xs text-ink-500 w-36">Birim maliyet (rapor için)
                  <DecimalInput min={0} className="input mt-1" value={l.unitCost} onChange={e => setLine(i, { unitCost: e.target.value })} data-testid={`sample-line-${i}-cost`} />
                </label>
                <span className="text-sm text-ink-600 pb-2">= {lineQty(l, material).toLocaleString('tr-TR', { maximumFractionDigits: 3 })} {unit}</span>
                {v.lines.length > 1 && (
                  <button type="button" className="btn-ghost ml-auto text-red-700" onClick={() => set({ lines: v.lines.filter((_, n) => n !== i) })} data-testid={`sample-line-${i}-remove`}>
                    <Trash2 className="w-4 h-4" /> Kaldır
                  </button>
                )}
              </div>
            </div>
          );
        })}
        <button type="button" className="btn-secondary" onClick={() => set({ lines: [...v.lines, emptyLine()] })} data-testid="sample-add-line">
          <Plus className="w-4 h-4" /> Kalem ekle
        </button>
      </section>

      <section className="card p-4 space-y-3">
        <h2 className="section-title">Seçenekler</h2>
        <label className={box}>
          <input type="checkbox" className="mt-0.5" checked={v.deductStock} disabled={v.charged} onChange={e => set({ deductStock: e.target.checked })} data-testid="sample-deduct-stock" />
          <span>Stoktan düş<span className="block text-xs text-ink-500">Gönderildiğinde ürün stoğu azalır; numune iptal edilirse geri eklenir.</span></span>
        </label>
        <label className={box}>
          <input type="checkbox" className="mt-0.5" checked={v.charged} disabled={v.recipientMode !== 'customer'} onChange={e => set({ charged: e.target.checked })} data-testid="sample-charged" />
          <span>Ücretli (cariye işle)<span className="block text-xs text-ink-500">
            {v.recipientMode !== 'customer' ? 'Aday için kullanılamaz; önce müşteriye çevirin.' : 'Gönderildiğinde satış faturası kesilir, müşteri borçlanır; stok faturayla düşer.'}
          </span></span>
        </label>
        <textarea className="input" rows={2} placeholder="Not" value={v.notes} onChange={e => set({ notes: e.target.value })} data-testid="sample-notes" />
      </section>

      {error && <p className="rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-sm text-red-700" role="alert" data-testid="sample-error">{error}</p>}
      <div className="flex gap-2 flex-wrap">
        <button type="submit" className="btn-primary" disabled={busy} data-testid="sample-save">
          {busy && <Loader2 className="w-4 h-4 animate-spin" />} {submitLabel}
        </button>
        {allowSendNow && (
          <button type="button" className="btn-secondary" disabled={busy} onClick={() => onSubmit(build(), true)} data-testid="sample-save-send">
            Kaydet ve gönderildi işaretle
          </button>
        )}
      </div>
    </form>
  );
}
