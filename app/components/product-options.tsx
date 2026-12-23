'use client';

// Ürün formundaki iki anahtar: "Bedenli ürün" ve "Stok takibi" (taban üreticisi ve hammaddecide gösterilmez).
import { canBeSized, isSized } from '@/lib/sizes';

export default function ProductOptions({ unit, sized, trackStock, onSized, onTrackStock }: {
  unit: string; sized: boolean | null; trackStock: boolean;
  onSized: (v: boolean) => void; onTrackStock: (v: boolean) => void;
}) {
  const row = 'flex items-start gap-2.5 cursor-pointer select-none';
  const box = 'w-4 h-4 mt-0.5 rounded border-ink-300 text-brand-700';
  return (
    <>
      {canBeSized(unit) && <label className={row}>
        <input type="checkbox" className={box} checked={isSized({ unit, sized })} onChange={e => onSized(e.target.checked)} data-testid="product-sized" />
        <span className="text-sm text-ink-800">Bedenli ürün
          <span className="block text-xs text-ink-500">Siparişte miktar beden beden girilir (S, M, L, 38, 40…). Stok ürün toplamında tutulur.</span></span>
      </label>}
      <label className={row}>
        <input type="checkbox" className={box} checked={trackStock} onChange={e => onTrackStock(e.target.checked)} data-testid="product-track-stock" />
        <span className="text-sm text-ink-800">Stok takibi
          <span className="block text-xs text-ink-500">Danışmanlık, montaj, nakliye gibi hizmet kalemlerinde kapatın.</span></span>
      </label>
    </>
  );
}
