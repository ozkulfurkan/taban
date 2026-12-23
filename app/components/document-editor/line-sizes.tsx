'use client';

// Kalemde beden / numara dağılımı: yazılınca miktar toplamdan gelir.
import { useState } from 'react';
import { fromPriceInput, normalizePriceInput } from '@/lib/price-input';
import { compareSizes } from '@/lib/sizes';

export default function LineSizes({ sizes, word, value, onChange, narrow, stock }: { narrow?: boolean; /** Bedenin kalan stoğu; verilirse kutunun altında yazar */ stock?: Record<string, number> | null; word: string; sizes: string[]; value?: Record<string, number>; onChange: (v: Record<string, number> | undefined) => void }) {
  const [open, setOpen] = useState(!!value && Object.keys(value).length > 0);
  // Ürünün bedenleri ve (eski kayıtta kalan) yazılmış diğer bedenler
  const keys = Array.from(new Set([...sizes, ...Object.keys(value ?? {})])).sort(compareSizes);
  const [text, setText] = useState<Record<string, string>>(() => Object.fromEntries(Object.entries(value ?? {}).map(([k, n]) => [k, String(n).replace('.', ',')])));
  if (!keys.length) return null;
  const set = (k: string, raw: string) => {
    const next = { ...text, [k]: normalizePriceInput(raw) };
    setText(next);
    const out: Record<string, number> = {};
    for (const [s, v] of Object.entries(next)) { const n = fromPriceInput(v); if (n > 0) out[s] = n; }
    onChange(Object.keys(out).length ? out : undefined);
  };
  return (
    <div data-testid="line-sizes">
      <label className="flex items-center gap-1.5 cursor-pointer select-none text-xs font-medium text-ink-500">
        <input type="checkbox" checked={open} onChange={e => { setOpen(e.target.checked); if (!e.target.checked) { setText({}); onChange(undefined); } }} className="w-4 h-4 rounded border-ink-300" />
        {word} dağılımı yaz
      </label>
      {open && (
        <div className={`mt-2 grid gap-1.5 ${narrow ? 'grid-cols-4' : 'grid-cols-5 sm:grid-cols-8'}`}>
          {keys.map(k => (
            <label key={k} className="text-center">
              <span className="block text-[11px] text-ink-500 truncate">{k}</span>
              <input type="text" inputMode="decimal" value={text[k] ?? ''} onChange={e => set(k, e.target.value)} placeholder="0" aria-label={`${word} ${k}`}
                className="w-full px-1 py-1.5 border border-ink-200 rounded-md text-sm text-center tabular-nums outline-none focus:ring-2 focus:ring-brand-600" />
              {stock && <span data-testid={`line-size-stock-${k}`} className={`block text-[11px] tabular-nums ${(value?.[k] ?? 0) > (stock[k] ?? 0) ? 'text-red-700 font-medium' : 'text-ink-500'}`}>{(stock[k] ?? 0).toLocaleString('tr-TR')} var</span>}
            </label>
          ))}
        </div>
      )}
    </div>
  );
}
