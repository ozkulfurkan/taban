'use client';

// Beden bazında stok ve sayım. Bedenli giriş ya da sayım yapılana kadar yalnız "say" çağrısı görünür.
import { useCallback, useEffect, useState } from 'react';
import DecimalInput from '@/app/components/decimal-input';
import { Loader2 } from '@/app/components/icons';
import { productSizes } from '@/lib/order-entry';
import { formatQty } from '@/lib/order-units';
import { compareSizes, sizeWord } from '@/lib/sizes';
import type { SizeStock } from '@/lib/size-stock';

export default function SizeStockCard({ product, onStock }: { product: any; onStock: (stock: number) => void }) {
  const [data, setData] = useState<SizeStock | null>(null);
  const [count, setCount] = useState<Record<string, string> | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const url = `/api/products/${product.id}/beden-stok`;
  const load = useCallback(() => { fetch(url).then(r => (r.ok ? r.json() : null)).then(d => { if (d) setData(d); }).catch(() => {}); }, [url]);
  // Üretim girişi ya da elle düzeltme stoğu değiştirince yenilenir
  useEffect(load, [load, product.stock]);
  if (!data) return null;

  const word = sizeWord(product.unit);
  const keys = Array.from(new Set([...productSizes(product), ...Object.keys(data.sizes)])).sort(compareSizes);
  const total = count ? keys.reduce((a, k) => a + (Number(count[k]) || 0), 0) : 0;
  const save = async () => {
    if (busy || !count) return;
    setBusy(true); setError('');
    try {
      const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sizes: Object.fromEntries(keys.map(k => [k, Number(count[k]) || 0])) }) });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) { setError(d.error || 'Kaydedilemedi'); return; }
      setData(d); setCount(null); onStock(d.stock);
    } catch { setError('Bağlantı kurulamadı, tekrar deneyin'); } finally { setBusy(false); }
  };

  return (
    <div className="border border-ink-200 rounded-xl p-3 space-y-2" data-testid="size-stock">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-ink-700">{word === 'beden' ? 'Beden' : 'Numara'} bazında stok</span>
        {!count && <button type="button" data-testid="size-count-open" className="text-xs font-medium text-brand-700 hover:underline"
          onClick={() => { setError(''); setCount(Object.fromEntries(keys.map(k => [k, data.started ? String(Math.max(0, data.sizes[k] ?? 0)) : '']))); }}>Sayım yap</button>}
      </div>
      {!count && !data.started && <p className="text-xs text-ink-500">Elinizdeki ürünü {word} {word} bir kez sayın; sonraki alış, üretim ve satışlar buradan izlenir.</p>}
      {(count || data.started) && (
        <div className="grid grid-cols-4 gap-1.5">
          {keys.map(k => {
            const n = data.sizes[k] ?? 0;
            return (
              <div key={k} className="text-center">
                <span className="block text-[11px] text-ink-500 truncate">{k}</span>
                {count ? <DecimalInput integer min={0} value={count[k] ?? ''} placeholder="0" aria-label={`Sayım ${k}`} onChange={e => setCount({ ...count, [k]: e.target.value })}
                  className="w-full px-1 py-1.5 border border-ink-200 rounded-md text-sm text-center tabular-nums outline-none focus:ring-2 focus:ring-brand-600" />
                  : <span data-testid={`size-stock-${k}`} className={`block py-1 rounded-md text-sm font-semibold tabular-nums ${n < 0 ? 'bg-red-50 text-red-700' : n ? 'bg-emerald-50 text-emerald-800' : 'bg-ink-50 text-ink-400'}`}>{n.toLocaleString('tr-TR')}</span>}
              </div>
            );
          })}
        </div>
      )}
      {!count && data.started && data.unsized !== 0 && <p className="text-xs text-amber-800" data-testid="size-unsized">{word === 'beden' ? 'Bedeni' : 'Numarası'} yazılmamış: {formatQty(data.unsized, product.unit)}. Sayım yapınca dağılır.</p>}
      {count && (<>
        <p className="text-xs text-ink-500">Toplam {formatQty(total, product.unit)}{total !== data.stock ? ` · stok ${formatQty(data.stock, product.unit)} yerine ${formatQty(total, product.unit)} olacak` : ''}</p>
        <div className="flex gap-2">
          <button type="button" onClick={() => setCount(null)} className="px-3 py-2 border border-ink-200 rounded-lg text-sm text-ink-600">Vazgeç</button>
          <button type="button" onClick={save} disabled={busy} data-testid="size-count-save" className="flex-1 flex items-center justify-center gap-2 px-3 py-2 bg-brand-700 hover:bg-brand-800 disabled:opacity-60 text-white rounded-lg text-sm font-semibold">
            {busy && <Loader2 className="w-4 h-4 animate-spin" />} Sayımı kaydet</button>
        </div>
      </>)}
      {error && <p role="alert" className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{error}</p>}
    </div>
  );
}
