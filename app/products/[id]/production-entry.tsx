'use client';

// "Üretildi: 50 adet": ürün stoğunu artırır, ayara göre reçetedeki hammaddeyi düşer. Son girişler geri alınabilir.
import DepotSelect, { useDepots } from '@/app/components/depot-select';
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import DecimalInput from '@/app/components/decimal-input';
import LineSizes from '@/app/components/document-editor/line-sizes';
import { Factory, Loader2, RotateCcw } from '@/app/components/icons';
import { fmtNeed, partNeed, partUnit } from '@/lib/material-needs';
import { formatQty } from '@/lib/order-units';
import { productSizes } from '@/lib/order-entry';
import { compareSizes, isSized, sizeWord, sumSizes } from '@/lib/sizes';
import { isDecimalUnit } from '@/lib/units';

type Entry = { id: string; delta: number; notes: string | null; sizes: Record<string, number> | null; createdAt: string; warehouse?: { name: string } | null };
const today = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Istanbul' });

export default function ProductionEntry({ product, onStock }: { product: any; onStock: (stock: number) => void }) {
  const [open, setOpen] = useState(false);
  const [qty, setQty] = useState('');
  const [sizes, setSizes] = useState<Record<string, number>>();
  const [date, setDate] = useState(today);
  const [notes, setNotes] = useState('');
  const depots = useDepots();
  const [depotId, setDepotId] = useState('');
  const [fromId, setFromId] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState<{ deductsMaterials: boolean; entries: Entry[] } | null>(null);
  const url = `/api/products/${product.id}/uretim`;

  const load = useCallback(() => {
    fetch(url).then(r => (r.ok ? r.json() : null)).then(d => { if (d) setInfo(d); }).catch(() => {});
  }, [url]);
  useEffect(load, [load]);

  const amount = sumSizes(sizes) || Number(qty) || 0;
  const parts: any[] = (product.parts ?? []).filter((p: any) => p.materialId);

  const send = async (method: 'POST' | 'DELETE', to: string, body?: unknown) => {
    setBusy(true);
    setError('');
    try {
      const res = await fetch(to, { method, ...(body ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}) });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) { setError(d.error || 'Kaydedilemedi'); return false; }
      onStock(d.stock);
      load();
      return true;
    } catch {
      setError('Bağlantı kurulamadı, tekrar deneyin');
      return false;
    } finally { setBusy(false); }
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!(amount > 0) || busy) return;
    if (await send('POST', url, { ...(sizes ? { sizes } : { quantity: amount }), date, notes, warehouseId: depotId || null, materialWarehouseId: fromId || null })) {
      setOpen(false); setQty(''); setSizes(undefined); setNotes(''); setDate(today());
    }
  };
  const undo = (x: Entry) => {
    if (busy || !window.confirm(`${formatQty(x.delta, product.unit)} üretim girişi geri alınsın mı? Ürün${info?.deductsMaterials ? ' ve hammadde' : ''} stoğu eski haline döner.`)) return;
    send('DELETE', `${url}/${x.id}`);
  };

  const input = 'w-full px-3 py-2 border border-ink-200 rounded-lg text-sm outline-none focus:ring-2 focus:ring-brand-500';
  return (
    <div className="space-y-2" data-testid="production">
      {!open ? (
        <button type="button" onClick={() => setOpen(true)} data-testid="production-open"
          className="w-full flex items-center justify-center gap-2 px-3 py-2.5 bg-brand-700 hover:bg-brand-800 text-white rounded-lg text-sm font-semibold">
          <Factory className="w-4 h-4" /> Üretim gir
        </button>
      ) : (
        <form onSubmit={save} className="space-y-3 border border-brand-200 bg-brand-50/40 rounded-xl p-3">
          <label className="block text-xs font-medium text-ink-600">Üretilen miktar ({product.unit})
            <DecimalInput autoFocus min={0} integer={!isDecimalUnit(product.unit)} value={sizes ? String(amount) : qty} readOnly={!!sizes} onChange={e => setQty(e.target.value)}
              data-testid="production-qty" className={`${input} mt-1 text-right text-base font-semibold ${sizes ? 'bg-ink-50' : 'bg-white'}`} />
          </label>
          {isSized(product) && <LineSizes narrow sizes={productSizes(product)} word={sizeWord(product.unit) === 'beden' ? 'Beden' : 'Numara'} value={sizes} onChange={setSizes} />}
          <div className="grid grid-cols-2 gap-2">
            <label className="block text-xs font-medium text-ink-600">Tarih
              <input type="date" value={date} max={today()} onChange={e => setDate(e.target.value)} className={`${input} mt-1 bg-white`} />
            </label>
            <label className="block text-xs font-medium text-ink-600">Not
              <input value={notes} onChange={e => setNotes(e.target.value)} maxLength={500} className={`${input} mt-1 bg-white`} />
            </label>
          </div>
          <DepotSelect depots={depots} value={depotId} onChange={setDepotId} label="Üretilen ürün hangi depoya girsin?" testId="production-depot" />
          {info?.deductsMaterials && parts.length > 0 && <DepotSelect depots={depots} value={fromId} onChange={setFromId} label="Hammadde hangi depodan düşsün?" testId="production-material-depot" />}
          {info && parts.length > 0 && (info.deductsMaterials ? (
            amount > 0 && (
              <ul className="text-xs text-ink-600 space-y-0.5" data-testid="production-materials">
                <li className="font-medium text-ink-700">Stoktan düşecek hammadde</li>
                {parts.map(p => <li key={p.id} className="flex justify-between gap-2"><span className="truncate">{p.material?.name ?? p.name}</span><span className="tabular-nums whitespace-nowrap">{fmtNeed(partNeed(p, amount), partUnit(p, p.material))}</span></li>)}
              </ul>
            )
          ) : (
            <p className="text-xs text-ink-500">Hammadde satışta düşüyor. Üretimde düşmesi için <Link href="/settings" className="text-brand-700 underline">Ayarlar</Link>.</p>
          ))}
          <div className="flex gap-2">
            <button type="button" onClick={() => { setOpen(false); setError(''); }} className="px-3 py-2 border border-ink-200 bg-white rounded-lg text-sm text-ink-600">Vazgeç</button>
            <button type="submit" disabled={busy || !(amount > 0)} data-testid="production-save"
              className="flex-1 flex items-center justify-center gap-2 px-3 py-2 bg-brand-700 hover:bg-brand-800 disabled:opacity-60 text-white rounded-lg text-sm font-semibold">
              {busy && <Loader2 className="w-4 h-4 animate-spin" />} Stoğa ekle
            </button>
          </div>
        </form>
      )}
      {error && <p role="alert" className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{error}</p>}
      {!!info?.entries.length && (
        <ul className="divide-y divide-ink-100 text-sm" data-testid="production-list">
          {info.entries.map(x => (
            <li key={x.id} className="flex items-center gap-2 py-1.5">
              <span className="min-w-0 flex-1">
                <span className="font-medium text-emerald-700">+{formatQty(x.delta, product.unit)}</span> <span className="text-xs text-ink-500">{new Date(x.createdAt).toLocaleDateString('tr-TR')}{x.warehouse ? ` · ${x.warehouse.name}` : ''}{x.notes ? ` · ${x.notes}` : ''}</span>
                {x.sizes && <span className="block text-xs text-ink-500 truncate">{Object.entries(x.sizes).sort(([a], [b]) => compareSizes(a, b)).map(([k, n]) => `${k}: ${n}`).join(' · ')}</span>}
              </span>
              <button type="button" onClick={() => undo(x)} disabled={busy} className="flex items-center gap-1 px-2 py-1 text-xs text-ink-600 hover:bg-ink-50 rounded"><RotateCcw className="w-3.5 h-3.5" /> Geri al</button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
